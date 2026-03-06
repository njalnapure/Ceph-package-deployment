import os
import logging
from flask import Flask, render_template, jsonify, request, flash, redirect, url_for
from flask_sqlalchemy import SQLAlchemy
from sqlalchemy.orm import DeclarativeBase
from ceph_manager import CephManager

# Configure logging
logging.basicConfig(level=logging.DEBUG)
logger = logging.getLogger(__name__)

class Base(DeclarativeBase):
    pass

db = SQLAlchemy(model_class=Base)
app = Flask(__name__)
app.secret_key = os.environ.get("SESSION_SECRET")

# Configure SQLAlchemy
app.config["SQLALCHEMY_DATABASE_URI"] = os.environ.get("DATABASE_URL", "sqlite:///ceph.db")
app.config["SQLALCHEMY_ENGINE_OPTIONS"] = {
    "pool_recycle": 300,
    "pool_pre_ping": True,
}
db.init_app(app)

# Initialize Ceph Manager
ceph_manager = CephManager()

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/deploy')
def deploy():
    return render_template('deploy.html')

@app.route('/monitor')
def monitor():
    return render_template('monitor.html')

@app.route('/api/deploy', methods=['POST'])
def deploy_cluster():
    try:
        data = request.json
        nodes = data.get('nodes', [])
        
        # Validate configuration
        if not nodes:
            return jsonify({'error': 'No nodes specified'}), 400
            
        # Deploy cluster
        deployment_result = ceph_manager.deploy_cluster(nodes)
        return jsonify(deployment_result)
    except Exception as e:
        logger.error(f"Deployment error: {str(e)}")
        return jsonify({'error': str(e)}), 500

@app.route('/api/status')
def get_status():
    try:
        status = ceph_manager.get_cluster_status()
        return jsonify(status)
    except Exception as e:
        logger.error(f"Status check error: {str(e)}")
        return jsonify({'error': str(e)}), 500

@app.route('/api/deployment-status')
def deployment_status():
    try:
        status = ceph_manager.get_deployment_status()
        return jsonify(status)
    except Exception as e:
        logger.error(f"Status check error: {str(e)}")
        return jsonify({'error': str(e)}), 500

@app.route('/api/test-connection', methods=['POST'])
def test_connection():
    try:
        data = request.json
        node = {
            'hostname': data.get('hostname'),
            'ip_address': data.get('ip_address'),
            'ssh_user': data.get('ssh_user'),
            'ssh_password': data.get('ssh_password')
        }

        # Validate required fields
        if not all(node.values()):
            return jsonify({'status': 'error', 'message': 'Missing required fields'}), 400

        success, message = ceph_manager.test_ssh_connectivity(node)
        return jsonify({
            'status': 'success' if success else 'error',
            'message': message
        })
    except Exception as e:
        logger.error(f"Connection test error: {str(e)}")
        return jsonify({'status': 'error', 'message': str(e)}), 500

@app.route('/api/check-dependencies')
def check_dependencies():
    try:
        missing_deps = ceph_manager.check_dependencies()
        return jsonify({
            'status': 'success',
            'missing_dependencies': missing_deps
        })
    except Exception as e:
        logger.error(f"Dependency check error: {str(e)}")
        return jsonify({'status': 'error', 'message': str(e)}), 500

@app.route('/api/install-dependency', methods=['POST'])
def install_dependency():
    try:
        package = request.json.get('package')
        if not package:
            return jsonify({'status': 'error', 'message': 'No package specified'}), 400

        success, message = ceph_manager.install_dependency(package)
        return jsonify({
            'status': 'success' if success else 'error',
            'message': message
        })
    except Exception as e:
        logger.error(f"Package installation error: {str(e)}")
        return jsonify({'status': 'error', 'message': str(e)}), 500

with app.app_context():
    db.create_all()

if __name__ == '__main__':
    app.run(host='0.0.0.0', port=5000, debug=True)