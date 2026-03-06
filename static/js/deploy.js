let nodeCount = 0;

function addNode() {
    const nodeContainer = document.getElementById('nodeContainer');
    const nodeDiv = document.createElement('div');
    nodeDiv.className = 'card mb-3';
    nodeDiv.innerHTML = `
        <div class="card-body">
            <div class="d-flex justify-content-between align-items-center mb-3">
                <h6 class="card-title">Node ${nodeCount + 1}</h6>
                <div>
                    <button type="button" class="btn btn-info btn-sm me-2" onclick="testConnection(this)">
                        <i data-feather="wifi"></i> Test Connection
                    </button>
                    <button type="button" class="btn btn-danger btn-sm" onclick="removeNode(this)">
                        <i data-feather="trash-2"></i>
                    </button>
                </div>
            </div>
            <div class="row">
                <div class="col-md-3">
                    <div class="mb-3">
                        <label class="form-label">Hostname</label>
                        <input type="text" class="form-control hostname" name="nodes[${nodeCount}][hostname]" required>
                    </div>
                </div>
                <div class="col-md-3">
                    <div class="mb-3">
                        <label class="form-label">IP Address</label>
                        <input type="text" class="form-control ip-address" name="nodes[${nodeCount}][ip_address]" 
                               pattern="^(?:[0-9]{1,3}\\.){3}[0-9]{1,3}$" required>
                    </div>
                </div>
                <div class="col-md-2">
                    <div class="mb-3">
                        <label class="form-label">Role</label>
                        <select class="form-select role" name="nodes[${nodeCount}][role]" required>
                            <option value="monitor">Monitor</option>
                            <option value="osd">OSD</option>
                            <option value="mds">MDS</option>
                        </select>
                    </div>
                </div>
                <div class="col-md-2">
                    <div class="mb-3">
                        <label class="form-label">SSH User</label>
                        <input type="text" class="form-control ssh-user" name="nodes[${nodeCount}][ssh_user]" value="root" required>
                    </div>
                </div>
                <div class="col-md-2">
                    <div class="mb-3">
                        <label class="form-label">SSH Password</label>
                        <input type="password" class="form-control ssh-password" name="nodes[${nodeCount}][ssh_password]" required>
                    </div>
                </div>
            </div>
            <div class="connection-status"></div>
        </div>
    `;
    nodeContainer.appendChild(nodeDiv);
    nodeCount++;
    feather.replace();
}

async function testConnection(button) {
    const nodeCard = button.closest('.card');
    const statusDiv = nodeCard.querySelector('.connection-status');
    const originalText = button.innerHTML;

    // Get node details
    const hostname = nodeCard.querySelector('.hostname').value;
    const ipAddress = nodeCard.querySelector('.ip-address').value;
    const sshUser = nodeCard.querySelector('.ssh-user').value;
    const sshPassword = nodeCard.querySelector('.ssh-password').value;

    // Validate required fields
    if (!hostname || !ipAddress || !sshUser || !sshPassword) {
        statusDiv.className = 'alert alert-warning mt-3';
        statusDiv.textContent = 'Please fill in all required fields';
        return;
    }

    try {
        button.disabled = true;
        button.innerHTML = '<span class="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span> Testing...';
        statusDiv.className = 'alert alert-info mt-3';
        statusDiv.textContent = 'Testing connection...';

        const response = await fetch('/api/test-connection', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                hostname,
                ip_address: ipAddress,
                ssh_user: sshUser,
                ssh_password: sshPassword
            })
        });

        const result = await response.json();

        if (result.status === 'success') {
            statusDiv.className = 'alert alert-success mt-3';
        } else {
            statusDiv.className = 'alert alert-danger mt-3';
        }
        statusDiv.textContent = result.message;

    } catch (error) {
        statusDiv.className = 'alert alert-danger mt-3';
        statusDiv.textContent = `Connection test failed: ${error.message}`;
    } finally {
        button.disabled = false;
        button.innerHTML = originalText;
        feather.replace();
    }
}

function removeNode(button) {
    button.closest('.card').remove();
}

let deploymentInterval;

function updateProgress() {
    fetch('/api/deployment-status')
        .then(response => response.json())
        .then(data => {
            const progressBar = document.getElementById('deploymentProgress');
            const progressText = document.getElementById('deploymentStatus');

            progressBar.style.width = `${data.progress}%`;
            progressBar.setAttribute('aria-valuenow', data.progress);
            progressText.textContent = data.status;

            if (data.progress === 100 || data.status.includes('error')) {
                clearInterval(deploymentInterval);
            }
        })
        .catch(error => {
            console.error('Progress update error:', error);
            clearInterval(deploymentInterval);
        });
}

async function checkDependencies() {
    const statusDiv = document.getElementById('deploymentStatus');
    const progressDiv = document.getElementById('deploymentProgress');
    const logsDiv = document.getElementById('deploymentLogs');

    try {
        statusDiv.textContent = 'Checking system dependencies...';
        progressDiv.style.width = '0%';
        progressDiv.setAttribute('aria-valuenow', 0);

        const response = await fetch('/api/check-dependencies');
        const result = await response.json();

        if (result.status === 'success' && result.missing_dependencies.length > 0) {
            // Create dependency installation section
            const dependencySection = document.createElement('div');
            dependencySection.className = 'alert alert-warning';
            dependencySection.innerHTML = `
                <h5>Missing Dependencies</h5>
                <p>The following dependencies need to be installed:</p>
                <div id="dependencyList" class="list-group mb-3"></div>
            `;

            // Add the section to the status div first
            statusDiv.innerHTML = '';
            statusDiv.appendChild(dependencySection);

            // Now we can safely get the dependencyList
            const dependencyList = document.getElementById('dependencyList');

            for (const pkg of result.missing_dependencies) {
                const item = document.createElement('div');
                item.className = 'list-group-item d-flex justify-content-between align-items-center';
                item.innerHTML = `
                    <span>${pkg}</span>
                    <button class="btn btn-primary btn-sm install-btn" 
                            onclick="installDependency('${pkg}', this)">
                        Install
                    </button>
                `;
                dependencyList.appendChild(item);
            }

            return false; // Don't proceed with deployment
        }

        return true; // All dependencies are installed
    } catch (error) {
        statusDiv.className = 'alert alert-danger';
        statusDiv.textContent = `Dependency check failed: ${error.message}`;
        return false;
    }
}

async function installDependency(package, button) {
    const originalText = button.innerHTML;
    const parentItem = button.closest('.list-group-item');
    try {
        button.disabled = true;
        button.innerHTML = '<span class="spinner-border spinner-border-sm"></span> Installing...';

        // Create or update status message
        let statusMsg = parentItem.querySelector('.status-message');
        if (!statusMsg) {
            statusMsg = document.createElement('div');
            statusMsg.className = 'status-message text-info mt-2 small';
            parentItem.appendChild(statusMsg);
        }
        statusMsg.textContent = 'Attempting installation...';

        const response = await fetch('/api/install-dependency', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ package })
        });

        const result = await response.json();

        if (result.status === 'success') {
            button.className = 'btn btn-success btn-sm';
            button.innerHTML = '<i data-feather="check"></i> Installed';
            feather.replace();

            // Remove status message on success
            if (statusMsg) {
                statusMsg.remove();
            }

            // Check if all dependencies are installed
            const dependencyList = document.getElementById('dependencyList');
            const remainingButtons = dependencyList.querySelectorAll('.btn-primary');
            if (remainingButtons.length === 0) {
                document.getElementById('deploymentStatus').innerHTML = 'All dependencies installed. Ready to deploy.';
            }
        } else {
            button.className = 'btn btn-warning btn-sm';
            button.innerHTML = '<i data-feather="alert-triangle"></i> Retry';
            button.disabled = false;

            // Create or update error message
            let errorMsg = parentItem.querySelector('.error-message');
            if (!errorMsg) {
                errorMsg = document.createElement('div');
                errorMsg.className = 'error-message text-danger mt-2 small';
                parentItem.appendChild(errorMsg);
            }

            if (result.message.includes('attempt')) {
                errorMsg.innerHTML = `
                    <strong>Installation Failed After Retries:</strong><br>
                    ${result.message}<br>
                    Click Retry to attempt installation again.
                `;
            } else if (result.message.includes('not found in Nix repository')) {
                errorMsg.innerHTML = `
                    <strong>Package Not Found:</strong><br>
                    The package "${package}" was not found in the Nix repository.<br>
                    Please verify the package name or contact support for assistance.
                `;
            } else if (package === 'cephadm') {
                errorMsg.innerHTML = `
                    <strong>Package Installation Note:</strong><br>
                    Cephadm installation requires manual setup in the Replit environment.
                    Please contact your system administrator for assistance.
                `;
            } else {
                errorMsg.innerHTML = `
                    <strong>Installation Failed:</strong><br>
                    ${result.message}
                `;
            }

            feather.replace();
        }
    } catch (error) {
        console.error('Installation error:', error);

        button.className = 'btn btn-warning btn-sm';
        button.innerHTML = '<i data-feather="alert-triangle"></i> Retry';
        button.disabled = false;

        // Create or update error message
        let errorMsg = parentItem.querySelector('.error-message');
        if (!errorMsg) {
            errorMsg = document.createElement('div');
            errorMsg.className = 'error-message text-danger mt-2 small';
            parentItem.appendChild(errorMsg);
        }

        errorMsg.innerHTML = `
            <strong>Connection Error:</strong><br>
            Could not connect to the package installation service.<br>
            Please try again or contact support if the issue persists.
        `;

        feather.replace();
    }
}

document.getElementById('deployForm').addEventListener('submit', async (e) => {
    e.preventDefault();

    // Check dependencies first
    const depsOk = await checkDependencies();
    if (!depsOk) {
        return;
    }

    const form = e.target;
    const formData = new FormData(form);
    const nodes = [];

    // Parse form data into nodes array
    for (let i = 0; i < nodeCount; i++) {
        const hostname = formData.get(`nodes[${i}][hostname]`);
        if (hostname) {
            nodes.push({
                hostname: hostname,
                ip_address: formData.get(`nodes[${i}][ip_address]`),
                role: formData.get(`nodes[${i}][role]`),
                ssh_user: formData.get(`nodes[${i}][ssh_user]`),
                ssh_password: formData.get(`nodes[${i}][ssh_password]`)
            });
        }
    }

    const statusDiv = document.getElementById('deploymentStatus');
    const progressDiv = document.getElementById('deploymentProgress');
    const logsDiv = document.getElementById('deploymentLogs');

    try {
        statusDiv.textContent = 'Testing SSH connectivity...';
        progressDiv.style.width = '0%';
        progressDiv.setAttribute('aria-valuenow', 0);

        // Start polling for progress updates
        deploymentInterval = setInterval(updateProgress, 2000);

        const response = await fetch('/api/deploy', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ nodes })
        });

        const result = await response.json();

        if (result.status === 'success') {
            statusDiv.textContent = 'Deployment completed successfully';
            progressDiv.style.width = '100%';
            progressDiv.setAttribute('aria-valuenow', 100);
        } else {
            throw new Error(result.message);
        }

        logsDiv.textContent = JSON.stringify(result, null, 2);
    } catch (error) {
        statusDiv.textContent = `Deployment failed: ${error.message}`;
        clearInterval(deploymentInterval);
        console.error('Deployment error:', error);
    }
});

// Add initial node
addNode();