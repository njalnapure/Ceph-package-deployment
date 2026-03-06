// Initialize charts
let charts = {
    monitor: null,
    osd: null,
    mds: null,
    storage: null,
    iops: null,
    latency: null
};

// Chart configuration
function createChart(ctx, type, label) {
    return new Chart(ctx, {
        type: type,
        data: {
            labels: [],
            datasets: [{
                label: label,
                data: [],
                borderWidth: 1,
                tension: 0.4
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            animation: false
        }
    });
}

// Initialize all charts
function initializeCharts() {
    const chartConfigs = {
        monitor: { type: 'line', label: 'Monitor Status' },
        osd: { type: 'line', label: 'OSD Status' },
        mds: { type: 'line', label: 'MDS Status' },
        storage: { type: 'doughnut', label: 'Storage Usage' },
        iops: { type: 'line', label: 'IOPS' },
        latency: { type: 'line', label: 'Latency (ms)' }
    };

    Object.entries(chartConfigs).forEach(([key, config]) => {
        const ctx = document.getElementById(`${key}Chart`);
        if (ctx) {
            charts[key] = createChart(ctx, config.type, config.label);
        }
    });
}

async function refreshStatus() {
    try {
        const response = await fetch('/api/status');
        const data = await response.json();

        const statusDiv = document.getElementById('clusterStatus');
        const monitorStatus = document.getElementById('monitorStatus');
        const osdStatus = document.getElementById('osdStatus');
        const mdsStatus = document.getElementById('mdsStatus');
        const storageMetrics = document.getElementById('storageMetrics');
        const alertsList = document.getElementById('alertsList');

        if (data.status === 'success') {
            const clusterData = JSON.parse(data.data);

            // Update cluster health
            statusDiv.className = 'alert';
            switch (clusterData.health.status) {
                case 'HEALTH_OK':
                    statusDiv.classList.add('alert-success');
                    break;
                case 'HEALTH_WARN':
                    statusDiv.classList.add('alert-warning');
                    break;
                case 'HEALTH_ERR':
                    statusDiv.classList.add('alert-danger');
                    break;
                default:
                    statusDiv.classList.add('alert-info');
            }
            statusDiv.textContent = `Cluster Health: ${clusterData.health.status}`;

            // Update component status
            monitorStatus.innerHTML = `
                <p>Active: ${clusterData.monmap.num_mons}</p>
                <p>Quorum: ${clusterData.quorum.length}</p>
            `;

            osdStatus.innerHTML = `
                <p>Total: ${clusterData.osdmap.num_osds}</p>
                <p>Up: ${clusterData.osdmap.num_up_osds}</p>
                <p>In: ${clusterData.osdmap.num_in_osds}</p>
            `;

            mdsStatus.innerHTML = `
                <p>Active: ${clusterData.fsmap.up || 0}</p>
                <p>Standby: ${clusterData.fsmap.standby || 0}</p>
            `;

            // Update storage metrics
            storageMetrics.innerHTML = `
                <tr>
                    <td>Total Storage</td>
                    <td>${formatBytes(clusterData.pgmap.bytes_total || 0)}</td>
                </tr>
                <tr>
                    <td>Used Storage</td>
                    <td>${formatBytes(clusterData.pgmap.bytes_used || 0)}</td>
                </tr>
                <tr>
                    <td>Available Storage</td>
                    <td>${formatBytes(clusterData.pgmap.bytes_avail || 0)}</td>
                </tr>
            `;

            // Update charts
            updateCharts(clusterData);

            // Update alerts
            if (clusterData.health.checks) {
                alertsList.innerHTML = '';
                Object.entries(clusterData.health.checks).forEach(([key, check]) => {
                    const alertItem = document.createElement('div');
                    alertItem.className = `list-group-item list-group-item-${check.severity.toLowerCase()}`;
                    alertItem.innerHTML = `
                        <h6 class="mb-1">${key}</h6>
                        <p class="mb-1">${check.summary.message}</p>
                    `;
                    alertsList.appendChild(alertItem);
                });
            }
        } else {
            throw new Error(data.message);
        }
    } catch (error) {
        console.error('Status refresh error:', error);
        document.getElementById('clusterStatus').className = 'alert alert-danger';
        document.getElementById('clusterStatus').textContent = `Error: ${error.message}`;
    }
}

function updateCharts(clusterData) {
    const timestamp = new Date().toLocaleTimeString();

    // Update Monitor Chart
    if (charts.monitor) {
        updateTimeSeriesChart(charts.monitor, timestamp, clusterData.monmap.num_mons);
    }

    // Update OSD Chart
    if (charts.osd) {
        updateTimeSeriesChart(charts.osd, timestamp, clusterData.osdmap.num_up_osds);
    }

    // Update MDS Chart
    if (charts.mds) {
        updateTimeSeriesChart(charts.mds, timestamp, clusterData.fsmap.up || 0);
    }

    // Update Storage Chart
    if (charts.storage) {
        const used = clusterData.pgmap.bytes_used || 0;
        const available = clusterData.pgmap.bytes_avail || 0;
        updateStorageChart(charts.storage, used, available);
    }

    // Update IOPS Chart
    if (charts.iops) {
        updateTimeSeriesChart(charts.iops, timestamp, clusterData.pgmap.op_per_sec || 0);
    }

    // Update Latency Chart
    if (charts.latency) {
        updateTimeSeriesChart(charts.latency, timestamp, clusterData.pgmap.avg_latency || 0);
    }
}

function updateTimeSeriesChart(chart, label, value) {
    const maxDataPoints = 20;

    chart.data.labels.push(label);
    chart.data.datasets[0].data.push(value);

    if (chart.data.labels.length > maxDataPoints) {
        chart.data.labels.shift();
        chart.data.datasets[0].data.shift();
    }

    chart.update();
}

function updateStorageChart(chart, used, available) {
    chart.data.labels = ['Used', 'Available'];
    chart.data.datasets[0].data = [used, available];
    chart.update();
}

function formatBytes(bytes) {
    const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
    if (bytes === 0) return '0 Bytes';
    const i = parseInt(Math.floor(Math.log(bytes) / Math.log(1024)));
    return Math.round(bytes / Math.pow(1024, i), 2) + ' ' + sizes[i];
}

// Initialize charts on page load
document.addEventListener('DOMContentLoaded', () => {
    initializeCharts();
    refreshStatus();
});

// Refresh status every 30 seconds
setInterval(refreshStatus, 30000);