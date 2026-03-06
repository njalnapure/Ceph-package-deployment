import subprocess
import logging
import json
from datetime import datetime
import shutil
import paramiko
import time
import os
import importlib

# Configure logging
logging.basicConfig(level=logging.DEBUG)
logger = logging.getLogger(__name__)

def import_replit_tools():
    """Import Replit tools with retry mechanism"""
    max_retries = 3
    retry_delay = 2  # seconds

    for attempt in range(max_retries):
        try:
            tools = importlib.import_module('tools')
            return tools.system_dependency_install_tool, True
        except ImportError as e:
            logger.warning(f"Attempt {attempt + 1}/{max_retries} to import Replit tools failed: {e}")
            if attempt < max_retries - 1:
                time.sleep(retry_delay)
    return None, False

# Initialize Replit tools
system_dependency_install_tool, REPLIT_TOOLS_AVAILABLE = import_replit_tools()

class CephManager:
    def __init__(self):
        self.logger = logging.getLogger(__name__)
        # Updated package names to match Nix repository names exactly
        self.required_packages = [
            'ntp',  # Changed from chrony to ntp as it's more commonly available in Nix
            'lvm2',
            'curl',
            'gnupg',
            'cryptsetup',
            'docker',
            'docker-compose-2'  # Updated to correct Nix package name
        ]
        self.deployment_progress = 0
        self.deployment_status = ""

    def check_privileges(self):
        """
        Check if the current environment has necessary privileges for installation
        Returns:
            tuple: (bool, str) - (has_privileges, message)
        """
        try:
            if not REPLIT_TOOLS_AVAILABLE:
                # Return True if we're in a Replit environment even without tools
                if os.environ.get('REPL_ID'):
                    return True, "Basic Replit environment detected"
                return False, "Not running in a Replit environment"

            # Check if we have write access to working directory
            if not os.access('.', os.W_OK):
                return False, "No write access to working directory"

            return True, "Required privileges available"
        except Exception as e:
            self.logger.error(f"Error checking privileges: {str(e)}")
            return False, f"Failed to verify privileges: {str(e)}"

    def check_dependencies(self):
        """
        Check if required system packages are installed
        """
        if not REPLIT_TOOLS_AVAILABLE:
            self.logger.warning("Replit tools not available. Will attempt installation anyway.")

        missing_packages = []
        for package in self.required_packages:
            if not self._is_package_installed(package):
                missing_packages.append(package)
        return missing_packages

    def _retry_installation(self, package, max_retries=3, retry_delay=2):
        """
        Retry package installation with specified attempts and delay
        """
        last_error = None
        for attempt in range(max_retries):
            try:
                # Try to reload tools on each attempt
                global system_dependency_install_tool
                if not REPLIT_TOOLS_AVAILABLE:
                    system_dependency_install_tool, success = import_replit_tools()
                    if not success:
                        self.logger.error(f"Failed to import tools on attempt {attempt + 1}")
                        continue

                # Install system package using Replit's system dependency tool
                self.logger.info(f"Installation attempt {attempt + 1}/{max_retries} for {package}")

                # Map package names for special cases
                install_name = package
                if package == 'docker-compose':
                    install_name = 'docker-compose-2'
                elif package == 'chrony':
                    install_name = 'ntp'  # Use ntp instead of chrony

                system_dependency_install_tool(dependency_list=[install_name])

                # Verify installation with a delay to allow for system updates
                time.sleep(retry_delay)
                if self._is_package_installed(package):
                    self.logger.info(f"Successfully installed {package} on attempt {attempt + 1}")
                    return True, f"{package} installed successfully on attempt {attempt + 1}"

                last_error = f"Package verification failed for {package} on attempt {attempt + 1}"
                self.logger.warning(last_error)

            except Exception as e:
                last_error = str(e)
                self.logger.error(f"Installation attempt {attempt + 1} failed: {last_error}")
                if attempt < max_retries - 1:
                    time.sleep(retry_delay)

        return False, f"Failed to install {package} after {max_retries} attempts. Last error: {last_error}"

    def install_dependency(self, package):
        """Install a single system dependency with retry mechanism"""
        # First check privileges
        has_privileges, priv_message = self.check_privileges()
        if not has_privileges:
            self.logger.error(f"Insufficient privileges: {priv_message}")
            return False, f"Installation requires elevated privileges: {priv_message}"

        try:
            # Special handling for cephadm as it's not in nixpkgs
            if package == 'cephadm':
                return False, "Cephadm needs to be installed manually in the Replit environment. Please contact system administrator."

            # Attempt installation with retry mechanism
            success, message = self._retry_installation(package)
            if success:
                return True, message

            if "not found" in message.lower():
                return False, f"Package '{package}' not found in Nix repository. Please verify the package name."
            return False, message

        except Exception as e:
            self.logger.error(f"Unexpected error installing {package}: {str(e)}")
            return False, str(e)

    def _is_package_installed(self, package):
        """Check if a package is installed"""
        try:
            # For Replit/Nix environment, we check if the command exists in PATH
            # Handle special cases
            check_name = package
            if package == 'docker-compose-2':
                check_name = 'docker-compose'
            elif package == 'chrony':
                check_name = 'ntpd'  # Check for ntpd instead of chrony

            result = shutil.which(check_name)
            self.logger.debug(f"Package check for {package} (checking {check_name}): {'Found' if result else 'Not found'}")
            return result is not None
        except Exception as e:
            self.logger.error(f"Error checking package installation: {str(e)}")
            return False

    def _update_progress(self, progress, status):
        """Update deployment progress and status"""
        self.deployment_progress = progress
        self.deployment_status = status
        return {"progress": progress, "status": status}

    def get_deployment_status(self):
        """Get current deployment progress and status"""
        return {
            "progress": self.deployment_progress,
            "status": self.deployment_status
        }

    def test_ssh_connectivity(self, node):
        """Test SSH connectivity to a node"""
        try:
            ssh = paramiko.SSHClient()
            ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())

            self.logger.info(f"Testing SSH connection to {node['hostname']} ({node['ip_address']})")
            ssh.connect(
                node['ip_address'],
                username=node['ssh_user'],
                password=node['ssh_password'],
                timeout=10
            )

            # Test basic command execution
            stdin, stdout, stderr = ssh.exec_command('echo "SSH test successful"')
            output = stdout.read().decode().strip()

            ssh.close()
            return True, output
        except Exception as e:
            self.logger.error(f"SSH connection failed: {str(e)}")
            return False, str(e)

    def deploy_cluster(self, nodes):
        """
        Deploy Ceph cluster on specified nodes using cephadm
        """
        try:
            # Check dependencies first
            self._update_progress(5, "Checking system dependencies...")
            missing_deps = self.check_dependencies()
            if missing_deps:
                return {
                    "status": "error",
                    "message": f"Missing required packages: {', '.join(missing_deps)}"
                }

            # Test SSH connectivity to all nodes
            self._update_progress(10, "Testing SSH connectivity...")
            for node in nodes:
                success, message = self.test_ssh_connectivity(node)
                if not success:
                    return {
                        "status": "error",
                        "message": f"SSH connection failed to {node['hostname']}: {message}"
                    }
                time.sleep(1)  # Avoid overwhelming the nodes

            # Validate node configuration
            self._update_progress(20, "Validating node configuration...")
            self._validate_nodes(nodes)

            # Bootstrap first monitor node
            self._update_progress(30, "Bootstrapping monitor node...")
            monitor_node = next(node for node in nodes if node['role'] == 'monitor')
            bootstrap_cmd = (
                f"cephadm --ssh-user {monitor_node['ssh_user']} "
                f"--ssh-password {monitor_node['ssh_password']} "
                f"bootstrap --mon-ip {monitor_node['ip_address']}"
            )
            self._execute_command(bootstrap_cmd)

            # Add remaining hosts
            self._update_progress(50, "Adding remaining hosts...")
            for node in nodes:
                if node != monitor_node:
                    add_host_cmd = (
                        f"cephadm --ssh-user {node['ssh_user']} "
                        f"--ssh-password {node['ssh_password']} "
                        f"add-host {node['hostname']}"
                    )
                    self._execute_command(add_host_cmd)

            # Deploy services
            self._update_progress(70, "Deploying services...")
            self._deploy_services(nodes)

            # Final checks
            self._update_progress(90, "Performing final checks...")
            status = self.get_cluster_status()

            self._update_progress(100, "Deployment completed")
            return {"status": "success", "message": "Deployment completed successfully"}

        except Exception as e:
            self.logger.error(f"Deployment error: {str(e)}")
            return {"status": "error", "message": str(e)}

    def _validate_nodes(self, nodes):
        """Validate node configuration"""
        required_roles = ['monitor', 'osd', 'mds']
        node_roles = [node['role'] for node in nodes]

        for role in required_roles:
            if role not in node_roles:
                raise ValueError(f"Missing required role: {role}")

    def _deploy_services(self, nodes):
        """Deploy Ceph services on nodes"""
        for node in nodes:
            if node['role'] == 'osd':
                self._update_progress(75, f"Deploying OSD on {node['hostname']}...")
                cmd = (
                    f"cephadm --ssh-user {node['ssh_user']} "
                    f"--ssh-password {node['ssh_password']} "
                    f"deploy osd {node['hostname']}"
                )
                self._execute_command(cmd)
            elif node['role'] == 'mds':
                self._update_progress(85, f"Deploying MDS on {node['hostname']}...")
                cmd = (
                    f"cephadm --ssh-user {node['ssh_user']} "
                    f"--ssh-password {node['ssh_password']} "
                    f"deploy mds {node['hostname']}"
                )
                self._execute_command(cmd)

    def _execute_command(self, command):
        """Execute shell command and return output"""
        try:
            process = subprocess.Popen(
                command,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                shell=True,
                universal_newlines=True
            )
            stdout, stderr = process.communicate()

            if process.returncode != 0:
                raise Exception(f"Command failed: {stderr}")

            return stdout
        except Exception as e:
            self.logger.error(f"Command execution error: {str(e)}")
            raise

    def get_cluster_status(self):
        """Get detailed Ceph cluster status"""
        try:
            # Get basic status
            status_output = self._execute_command('ceph status --format json')

            # Get additional metrics
            pg_dump = self._execute_command('ceph pg dump --format json')
            osd_df = self._execute_command('ceph osd df --format json')
            fs_status = self._execute_command('ceph fs status --format json')

            # Combine all metrics
            status_data = json.loads(status_output)

            try:
                pg_data = json.loads(pg_dump)
                status_data['pgmap'].update(pg_data)
            except:
                self.logger.warning("Failed to parse PG dump data")

            try:
                osd_data = json.loads(osd_df)
                status_data['osd_stats'] = osd_data
            except:
                self.logger.warning("Failed to parse OSD df data")

            try:
                fs_data = json.loads(fs_status)
                status_data['fs_detailed'] = fs_data
            except:
                self.logger.warning("Failed to parse FS status data")

            return {'status': 'success', 'data': json.dumps(status_data)}
        except Exception as e:
            self.logger.error(f"Status check error: {str(e)}")
            return {'status': 'error', 'message': str(e)}