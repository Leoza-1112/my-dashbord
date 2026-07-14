// Real-time Monitoring Dashboard
class MonitoringDashboard {
    constructor() {
        this.charts = {};
        this.ws = null;
        this.reconnectAttempts = 0;
        this.maxReconnectAttempts = 5;
        this.metricsHistory = {
            throughput: [],
            latency: [],
            dataIn: [],
            dataOut: [],
            errors: []
        };
        this.endpointStats = {};
        this.requestLog = [];
        this.maxLogEntries = 100;
        this.updateInterval = null;
        
        this.init();
    }

    init() {
        this.initCharts();
        this.initWebSocket();
        this.startPeriodicUpdates();
        this.bindEvents();
        this.checkServiceHealth();
    }

    initCharts() {
        const commonOptions = {
            responsive: true,
            maintainAspectRatio: false,
            animation: { duration: 300 },
            plugins: { legend: { display: false } },
            scales: {
                x: { grid: { display: false }, ticks: { color: '#94a3b8', font: { size: 10 } } },
                y: { grid: { color: '#e2e8f0' }, ticks: { color: '#94a3b8', font: { size: 10 } }, beginAtZero: true }
            }
        };

        // Throughput Chart
        this.charts.throughput = new Chart(document.getElementById('throughput-chart'), {
            type: 'line',
            data: { labels: [], datasets: [
                { label: 'Requests/min', data: [], borderColor: '#2563eb', backgroundColor: '#2563eb20', fill: true, tension: 0.3, pointRadius: 0 }
            ]},
            options: commonOptions
        });

        // Latency Chart
        this.charts.latency = new Chart(document.getElementById('latency-chart'), {
            type: 'line',
            data: { labels: [], datasets: [
                { label: 'Avg (ms)', data: [], borderColor: '#059669', backgroundColor: '#05966920', fill: true, tension: 0.3, pointRadius: 0 },
                { label: 'P95 (ms)', data: [], borderColor: '#d97706', backgroundColor: '#d9770620', fill: false, tension: 0.3, pointRadius: 0, borderDash: [5, 5] }
            ]},
            options: commonOptions
        });

        // Data Transfer Chart
        this.charts.transfer = new Chart(document.getElementById('transfer-chart'), {
            type: 'line',
            data: { labels: [], datasets: [
                { label: 'In (KB/s)', data: [], borderColor: '#2563eb', backgroundColor: '#2563eb20', fill: true, tension: 0.3, pointRadius: 0 },
                { label: 'Out (KB/s)', data: [], borderColor: '#059669', backgroundColor: '#05966920', fill: true, tension: 0.3, pointRadius: 0 }
            ]},
            options: commonOptions
        });

        // Error Chart
        this.charts.errors = new Chart(document.getElementById('error-chart'), {
            type: 'line',
            data: { labels: [], datasets: [
                { label: 'Error %', data: [], borderColor: '#dc2626', backgroundColor: '#dc262620', fill: true, tension: 0.3, pointRadius: 0 }
            ]},
            options: { ...commonOptions, scales: { ...commonOptions.scales, y: { ...commonOptions.scales.y, max: 100 } } }
        });
    }

    initWebSocket() {
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const wsUrl = `${protocol}//${window.location.host}/monitoring-ws`;
        
        try {
            this.ws = new WebSocket(wsUrl);
            
            this.ws.onopen = () => {
                console.log('WebSocket connected');
                this.reconnectAttempts = 0;
                this.updateConnectionStatus(true);
            };
            
            this.ws.onmessage = (event) => {
                try {
                    const data = JSON.parse(event.data);
                    this.handleWebSocketMessage(data);
                } catch (e) {
                    console.error('WS message parse error:', e);
                }
            };
            
            this.ws.onclose = () => {
                console.log('WebSocket disconnected');
                this.updateConnectionStatus(false);
                this.attemptReconnect();
            };
            
            this.ws.onerror = (error) => {
                console.error('WebSocket error:', error);
            };
        } catch (e) {
            console.error('WebSocket init error:', e);
            this.startPollingFallback();
        }
    }

    attemptReconnect() {
        if (this.reconnectAttempts < this.maxReconnectAttempts) {
            this.reconnectAttempts++;
            setTimeout(() => this.initWebSocket(), 2000 * this.reconnectAttempts);
        } else {
            this.startPollingFallback();
        }
    }

    startPollingFallback() {
        if (this.updateInterval) return;
        this.updateInterval = setInterval(() => this.fetchMetrics(), 2000);
    }

    handleWebSocketMessage(data) {
        switch (data.type) {
            case 'metrics':
                this.updateMetrics(data.payload);
                break;
            case 'request':
                this.addRequestLog(data.payload);
                break;
            case 'endpoint_stats':
                this.updateEndpointStats(data.payload);
                break;
            case 'health':
                this.updateHealthStatus(data.payload);
                break;
        }
    }

    updateMetrics(data) {
        const now = new Date();
        const timeLabel = now.toLocaleTimeString('en-US', { hour12: false, minute: '2-digit', second: '2-digit' });
        
        // Update overview metrics
        document.getElementById('total-requests').textContent = this.formatNumber(data.totalRequests || 0);
        document.getElementById('requests-per-min').textContent = this.formatNumber(data.requestsPerMin || 0);
        document.getElementById('data-in').textContent = this.formatBytes(data.bytesIn || 0) + '/s';
        document.getElementById('data-out').textContent = this.formatBytes(data.bytesOut || 0) + '/s';
        document.getElementById('avg-latency').textContent = (data.avgLatency || 0).toFixed(1) + ' ms';
        document.getElementById('error-rate').textContent = (data.errorRate || 0).toFixed(2) + '%';
        document.getElementById('last-update').textContent = `Last update: ${timeLabel}`;

        // Add to history
        this.addToHistory('throughput', data.requestsPerMin || 0);
        this.addToHistory('latency', { avg: data.avgLatency || 0, p95: data.p95Latency || 0 });
        this.addToHistory('dataIn', (data.bytesIn || 0) / 1024);
        this.addToHistory('dataOut', (data.bytesOut || 0) / 1024);
        this.addToHistory('errors', data.errorRate || 0);

        // Update charts
        this.updateCharts();
    }

    addToHistory(key, value) {
        const maxPoints = 60;
        if (key === 'latency') {
            this.metricsHistory.latency.push({ avg: value.avg, p95: value.p95 });
        } else {
            this.metricsHistory[key].push(value);
        }
        
        Object.keys(this.metricsHistory).forEach(k => {
            if (this.metricsHistory[k].length > maxPoints) {
                this.metricsHistory[k].shift();
            }
        });
    }

    updateCharts() {
        const labels = this.metricsHistory.throughput.map((_, i) => 
            new Date(Date.now() - (this.metricsHistory.throughput.length - i) * 2000).toLocaleTimeString('en-US', { hour12: false, minute: '2-digit', second: '2-digit' })
        );

        // Throughput
        this.charts.throughput.data.labels = labels;
        this.charts.throughput.data.datasets[0].data = this.metricsHistory.throughput;
        this.charts.throughput.update('none');

        // Latency
        this.charts.latency.data.labels = labels;
        this.charts.latency.data.datasets[0].data = this.metricsHistory.latency.map(d => d.avg);
        this.charts.latency.data.datasets[1].data = this.metricsHistory.latency.map(d => d.p95);
        this.charts.latency.update('none');

        // Transfer
        this.charts.transfer.data.labels = labels;
        this.charts.transfer.data.datasets[0].data = this.metricsHistory.dataIn;
        this.charts.transfer.data.datasets[1].data = this.metricsHistory.dataOut;
        this.charts.transfer.update('none');

        // Errors
        this.charts.errors.data.labels = labels;
        this.charts.errors.data.datasets[0].data = this.metricsHistory.errors;
        this.charts.errors.update('none');
    }

    addRequestLog(request) {
        this.requestLog.unshift({
            ...request,
            timestamp: new Date()
        });
        
        if (this.requestLog.length > this.maxLogEntries) {
            this.requestLog.pop();
        }
        
        this.renderRequestLog();
    }

    renderRequestLog() {
        const container = document.getElementById('requests-log');
        container.innerHTML = this.requestLog.map(req => `
            <div class="log-entry ${req.error ? 'error' : ''}">
                <span class="log-time">${req.timestamp.toLocaleTimeString()}</span>
                <span class="log-method ${req.method.toLowerCase()}">${req.method}</span>
                <span class="log-endpoint">${req.endpoint}</span>
                <span class="log-status ${req.status >= 400 ? 'error' : ''}">${req.status}</span>
                <span class="log-latency">${req.latency}ms</span>
                <span class="log-size">${this.formatBytes(req.bytesIn)} / ${this.formatBytes(req.bytesOut)}</span>
                ${req.error ? `<span class="log-error">${req.error}</span>` : ''}
            </div>
        `).join('');
    }

    updateEndpointStats(stats) {
        this.endpointStats = stats;
        this.renderEndpointTable();
    }

    renderEndpointTable() {
        const tbody = document.querySelector('#endpoint-table tbody');
        tbody.innerHTML = Object.entries(this.endpointStats).map(([key, stat]) => `
            <tr>
                <td>${stat.endpoint}</td>
                <td><span class="method-badge ${stat.method.toLowerCase()}">${stat.method}</span></td>
                <td>${this.formatNumber(stat.count)}</td>
                <td>${stat.avgLatency.toFixed(1)}ms</td>
                <td>${stat.errors}</td>
                <td class="${stat.errorRate > 5 ? 'text-red-600' : stat.errorRate > 1 ? 'text-yellow-600' : ''}">${stat.errorRate.toFixed(2)}%</td>
                <td>${this.formatBytes(stat.bytesIn)}/s</td>
                <td>${this.formatBytes(stat.bytesOut)}/s</td>
                <td>${stat.lastCalled ? new Date(stat.lastCalled).toLocaleTimeString() : '-'}</td>
            </tr>
        `).join('');
    }

    updateHealthStatus(health) {
        const statuses = {
            'api-status': health.api,
            'db-status': health.database,
            'ai-status': health.aiService
        };
        
        Object.entries(statuses).forEach(([id, status]) => {
            const el = document.getElementById(id);
            if (el) {
                el.className = 'status-dot ' + (status === 'healthy' ? 'healthy' : status === 'degraded' ? 'warning' : 'error');
                el.title = `${id.replace('-status', '').toUpperCase()}: ${status}`;
            }
        });
    }

    updateConnectionStatus(connected) {
        const indicator = document.getElementById('api-status');
        if (indicator) {
            indicator.className = 'status-dot ' + (connected ? 'healthy' : 'error');
        }
    }

    checkServiceHealth() {
        fetch('/api/health')
            .then(r => r.json())
            .then(data => this.updateHealthStatus(data))
            .catch(() => this.updateHealthStatus({ api: 'error', database: 'unknown', aiService: 'unknown' }));
    }

    async fetchMetrics() {
        try {
            const [metrics, endpoints, health] = await Promise.all([
                fetch('/api/monitoring/metrics').then(r => r.json()),
                fetch('/api/monitoring/endpoints').then(r => r.json()),
                fetch('/api/health').then(r => r.json())
            ]);
            
            this.updateMetrics(metrics);
            this.updateEndpointStats(endpoints);
            this.updateHealthStatus(health);
        } catch (e) {
            console.error('Failed to fetch metrics:', e);
        }
    }

    startPeriodicUpdates() {
        // Fetch initial data
        this.fetchMetrics();
        // Then every 5 seconds as fallback
        setInterval(() => this.fetchMetrics(), 5000);
    }

    bindEvents() {
        document.getElementById('clear-log')?.addEventListener('click', () => {
            this.requestLog = [];
            this.renderRequestLog();
        });

        // Timeframe selectors
        ['throughput', 'latency', 'transfer', 'error'].forEach(type => {
            const select = document.getElementById(`${type}-timeframe`);
            if (select) {
                select.addEventListener('change', () => this.updateChartTimeframe(type, select.value));
            }
        });
    }

    updateChartTimeframe(type, timeframe) {
        // Implementation for changing timeframe
        console.log(`Change ${type} chart to ${timeframe}`);
    }

    formatNumber(num) {
        if (num >= 1000000) return (num / 1000000).toFixed(1) + 'M';
        if (num >= 1000) return (num / 1000).toFixed(1) + 'K';
        return num.toString();
    }

    formatBytes(bytes) {
        if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
        if (bytes >= 1024) return (bytes / 1024).toFixed(1) + ' KB';
        return bytes + ' B';
    }
}

// Data Flow Diagram
function renderDataFlowDiagram() {
    const container = document.getElementById('data-flow-diagram');
    if (!container) return;
    
    container.innerHTML = `
        <svg viewBox="0 0 800 200" class="w-full h-64" preserveAspectRatio="xMidYMid meet">
            <defs>
                <marker id="arrowhead" markerWidth="10" markerHeight="7" refX="9" refY="3.5" orient="auto">
                    <polygon points="0 0, 10 3.5, 0 7" fill="#64748b" />
                </marker>
                <linearGradient id="flowGradient" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" style="stop-color:#2563eb;stop-opacity:0.8" />
                    <stop offset="100%" style="stop-color:#059669;stop-opacity:0.8" />
                </linearGradient>
            </defs>
            
            <!-- Client -->
            <g class="flow-node" data-label="Client/Browser">
                <rect x="20" y="60" width="120" height="80" rx="8" fill="#f1f5f9" stroke="#64748b" stroke-width="2"/>
                <text x="80" y="85" text-anchor="middle" font-weight="600" fill="#334155" font-size="13">Client</text>
                <text x="80" y="105" text-anchor="middle" fill="#64748b" font-size="11">Browser</text>
                <text x="80" y="125" text-anchor="middle" fill="#2563eb" font-size="11" id="client-stats">↑0 ↓0</text>
            </g>
            
            <!-- Arrow to PHP -->
            <path d="M140 100 H200" stroke="#64748b" stroke-width="2" fill="none" marker-end="url(#arrowhead)"/>
            <text x="170" y="55" text-anchor="middle" fill="#64748b" font-size="10" id="flow-1">HTTP/JSON</text>
            
            <!-- PHP API -->
            <g class="flow-node" data-label="PHP API">
                <rect x="220" y="40" width="140" height="120" rx="8" fill="#fef3c7" stroke="#d97706" stroke-width="2"/>
                <text x="290" y="70" text-anchor="middle" font-weight="600" fill="#92400e" font-size="13">PHP API</text>
                <text x="290" y="90" text-anchor="middle" fill="#b45309" font-size="11">XAMPP / Laravel</text>
                <text x="290" y="110" text-anchor="middle" fill="#d97706" font-size="11" id="php-stats">Req: 0 | Err: 0</text>
                <text x="290" y="130" text-anchor="middle" fill="#d97706" font-size="11" id="php-latency">Avg: 0ms</text>
            </g>
            
            <!-- Arrow to MySQL -->
            <path d="M290 160 V220" stroke="#64748b" stroke-width="2" fill="none" marker-end="url(#arrowhead)"/>
            <text x="305" y="190" text-anchor="middle" fill="#64748b" font-size="10">SQL Queries</text>
            
            <!-- MySQL -->
            <g class="flow-node" data-label="MySQL Database">
                <rect x="240" y="220" width="100" height="60" rx="8" fill="#ecfdf5" stroke="#059669" stroke-width="2"/>
                <text x="290" y="245" text-anchor="middle" font-weight="600" fill="#065f46" font-size="13">MySQL</text>
                <text x="290" y="265" text-anchor="middle" fill="#059669" font-size="11" id="mysql-stats">Q: 0 | 0ms</text>
            </g>
            
            <!-- Arrow to AI Service -->
            <path d="M360 100 H420" stroke="#64748b" stroke-width="2" fill="none" marker-end="url(#arrowhead)"/>
            <text x="390" y="55" text-anchor="middle" fill="#64748b" font-size="10" id="flow-2">HTTP/REST</text>
            
            <!-- Python AI Service -->
            <g class="flow-node" data-label="Python AI Service">
                <rect x="440" y="40" width="160" height="120" rx="8" fill="#faf5ff" stroke="#7c3aed" stroke-width="2"/>
                <text x="520" y="70" text-anchor="middle" font-weight="600" fill="#5b21b6" font-size="13">Python AI</text>
                <text x="520" y="90" text-anchor="middle" fill="#6d28d9" font-size="11">Flask + DeepSeek V4</text>
                <text x="520" y="110" text-anchor="middle" fill="#7c3aed" font-size="11" id="ai-stats">Calls: 0 | Tokens: 0</text>
                <text x="520" y="130" text-anchor="middle" fill="#7c3aed" font-size="11" id="ai-latency">Avg: 0ms</text>
            </g>
            
            <!-- Arrow to NVIDIA -->
            <path d="M520 160 V220" stroke="#64748b" stroke-width="2" fill="none" marker-end="url(#arrowhead)"/>
            <text x="535" y="190" text-anchor="middle" fill="#64748b" font-size="10" id="flow-3">API Calls</text>
            
            <!-- NVIDIA API -->
            <g class="flow-node" data-label="NVIDIA API">
                <rect x="470" y="220" width="100" height="60" rx="8" fill="#fef2f2" stroke="#dc2626" stroke-width="2"/>
                <text x="520" y="245" text-anchor="middle" font-weight="600" fill="#991b1b" font-size="13">NVIDIA</text>
                <text x="520" y="265" text-anchor="middle" fill="#dc2626" font-size="11" id="nvidia-stats">Req: 0 | 401?</text>
            </g>
            
            <!-- Response arrows (dashed back) -->
            <path d="M440 100 H380" stroke="#22c55e" stroke-width="1.5" stroke-dasharray="5,5" fill="none" marker-end="url(#arrowhead)"/>
            <path d="M220 100 H160" stroke="#22c55e" stroke-width="1.5" stroke-dasharray="5,5" fill="none" marker-end="url(#arrowhead)"/>
            <path d="M290 220 V180" stroke="#22c55e" stroke-width="1.5" stroke-dasharray="5,5" fill="none" marker-end="url(#arrowhead)"/>
            <path d="M520 220 V180" stroke="#22c55e" stroke-width="1.5" stroke-dasharray="5,5" fill="none" marker-end="url(#arrowhead)"/>
        </svg>
    `;
}

function updateDataFlowStats(stats) {
    // Update flow labels with real data
    const elements = {
        'client-stats': `↑${formatBytes(stats.client?.bytesOut || 0)}/s ↓${formatBytes(stats.client?.bytesIn || 0)}/s`,
        'php-stats': `Req: ${stats.php?.requests || 0} | Err: ${stats.php?.errors || 0}`,
        'php-latency': `Avg: ${stats.php?.avgLatency || 0}ms`,
        'mysql-stats': `Q: ${stats.mysql?.queries || 0} | ${stats.mysql?.avgLatency || 0}ms`,
        'ai-stats': `Calls: ${stats.ai?.calls || 0} | Tokens: ${formatNumber(stats.ai?.tokens || 0)}`,
        'ai-latency': `Avg: ${stats.ai?.avgLatency || 0}ms`,
        'nvidia-stats': `Req: ${stats.nvidia?.requests || 0} | ${stats.nvidia?.status || 'OK'}`,
        'flow-1': `${stats.php?.requestsPerSec || 0} req/s`,
        'flow-2': `${stats.ai?.callsPerSec || 0} calls/s`,
        'flow-3': `${stats.nvidia?.requestsPerSec || 0} req/s`
    };
    
    Object.entries(elements).forEach(([id, text]) => {
        const el = document.getElementById(id);
        if (el) el.textContent = text;
    });
}

// Initialize on DOM ready
document.addEventListener('DOMContentLoaded', () => {
    window.monitoring = new MonitoringDashboard();
    renderDataFlowDiagram();
    
    // Update flow stats periodically
    setInterval(() => {
        if (window.monitoring && window.monitoring.endpointStats) {
            const stats = deriveFlowStats(window.monitoring.endpointStats);
            updateDataFlowStats(stats);
        }
    }, 2000);
});

function deriveFlowStats(endpointStats) {
    let phpReq = 0, phpErr = 0, phpLat = 0, mysqlQ = 0, aiCalls = 0, aiTokens = 0, aiLat = 0, nvidiaReq = 0;
    
    Object.values(endpointStats).forEach(s => {
        phpReq += s.count;
        phpErr += s.errors;
        phpLat += s.avgLatency * s.count;
        if (s.endpoint.includes('/chat')) {
            aiCalls += s.count;
            aiTokens += s.count * 1500; // estimate
            aiLat += s.avgLatency * s.count;
        }
        if (s.endpoint.includes('/metrics') || s.endpoint.includes('/projects')) {
            mysqlQ += s.count;
        }
    });
    
    return {
        client: { bytesIn: phpReq * 2000, bytesOut: phpReq * 500 },
        php: { requests: phpReq, errors: phpErr, avgLatency: phpReq ? Math.round(phpLat / phpReq) : 0, requestsPerSec: phpReq / 60 },
        mysql: { queries: mysqlQ, avgLatency: mysqlQ ? 5 : 0 },
        ai: { calls: aiCalls, tokens: aiTokens, avgLatency: aiCalls ? Math.round(aiLat / aiCalls) : 0, callsPerSec: aiCalls / 60 },
        nvidia: { requests: aiCalls, requestsPerSec: aiCalls / 60, status: 'OK' }
    };
}

function formatNumber(num) {
    if (num >= 1000000) return (num / 1000000).toFixed(1) + 'M';
    if (num >= 1000) return (num / 1000).toFixed(1) + 'K';
    return num.toString();
}

function formatBytes(bytes) {
    if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
    if (bytes >= 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return bytes + ' B';
}

// Helper to show projects page
function showProjects() {
    window.location.href = 'index.html';
}