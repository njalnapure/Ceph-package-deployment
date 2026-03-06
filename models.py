from app import db
from datetime import datetime

class Node(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    hostname = db.Column(db.String(128), nullable=False)
    ip_address = db.Column(db.String(15), nullable=False)
    role = db.Column(db.String(20), nullable=False)  # monitor, osd, mds
    ssh_user = db.Column(db.String(50), nullable=False, default='root')
    ssh_password = db.Column(db.String(256))  # Store encrypted if needed
    status = db.Column(db.String(20), default='pending')
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

class Deployment(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    status = db.Column(db.String(20), default='pending')
    log = db.Column(db.Text)
    started_at = db.Column(db.DateTime, default=datetime.utcnow)
    completed_at = db.Column(db.DateTime)