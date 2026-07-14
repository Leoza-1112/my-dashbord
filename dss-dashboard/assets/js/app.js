// DSS Dashboard - Main Application
const API_BASE = 'http://localhost:8001';
const AI_SERVICE_URL = 'http://localhost:5001';

// State
let currentProjectId = null;
let currentChatSessionId = null;
let projects = [];
let charts = {};

// DOM Elements
const sidebar = document.getElementById('sidebar');
const sidebarToggle = document.getElementById('sidebar-toggle');
const projectList = document.getElementById('project-list');
const newProjectBtn = document.getElementById('new-project-btn');
const pageTitle = document.getElementById('page-title');
const dashboard = document.getElementById('dashboard');
const emptyState = document.getElementById('empty-state');
const metricsGrid = document.getElementById('metrics-grid');
const metricsTableBody = document.querySelector('#metrics-table tbody');
const chatPanel = document.getElementById('chat-panel');
const chatToggle = document.getElementById('chat-toggle');
const chatClose = document.getElementById('chat-close');
const chatMessages = document.getElementById('chat-messages');
const chatForm = document.getElementById('chat-form');
const chatInput = document.getElementById('chat-input');
const chatSubmit = document.getElementById('chat-submit');
const typingIndicator = document.getElementById('typing-indicator');
const chatBadge = document.getElementById('chat-badge');
const projectModal = document.getElementById('project-modal');
const projectForm = document.getElementById('project-form');
const modalTitle = document.getElementById('modal-title');
const projectIdInput = document.getElementById('project-id');
const reasoningModal = document.getElementById('reasoning-modal');
const reasoningContent = document.getElementById('reasoning-content');

// Initialize
document.addEventListener('DOMContentLoaded', () => {
    initEventListeners();
    loadProjects();
    checkAIService();
});

// Event Listeners
function initEventListeners() {
    // Sidebar toggle
    sidebarToggle?.addEventListener('click', () => sidebar.classList.toggle('open'));
    
    // New project
    newProjectBtn?.addEventListener('click', () => openProjectModal());
    
    // Project form
    projectForm?.addEventListener('submit', handleProjectSubmit);
    
    // Modal close buttons
    document.querySelectorAll('.modal-close, .modal-cancel').forEach(btn => {
        btn.addEventListener('click', closeModals);
    });
    
    document.querySelectorAll('.modal-overlay').forEach(overlay => {
        overlay.addEventListener('click', closeModals);
    });
    
    // Chat toggle
    chatToggle?.addEventListener('click', () => chatPanel.classList.toggle('open'));
    chatClose?.addEventListener('click', () => chatPanel.classList.remove('open'));
    
    // Chat form
    chatForm?.addEventListener('submit', handleChatSubmit);
    
    // Reasoning modal close
    document.querySelectorAll('.reasoning-close').forEach(btn => {
        btn.addEventListener('click', () => reasoningModal.classList.add('hidden'));
    });
    
    // Auto-resize textarea
    chatInput?.addEventListener('input', function() {
        this.style.height = 'auto';
        this.style.height = Math.min(this.scrollHeight, 150) + 'px';
    });
    
    // Enter to send, Shift+Enter for newline
    chatInput?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            chatForm.dispatchEvent(new Event('submit'));
        }
    });
}

// API Helper
async function apiRequest(endpoint, options = {}) {
    const url = `${API_BASE}${endpoint}`;
    const defaultOptions = {
        headers: {
            'Content-Type': 'application/json',
        },
    };
    
    const response = await fetch(url, { ...defaultOptions, ...options });
    const data = await response.json();
    
    if (!response.ok) {
        throw new Error(data.error || `HTTP ${response.status}`);
    }
    
    return data;
}

// Load Projects
async function loadProjects() {
    try {
        const data = await apiRequest('/projects');
        projects = data.data || [];
        renderProjectList();
    } catch (error) {
        console.error('Failed to load projects:', error);
        showToast('Failed to load projects', 'error');
    }
}

function renderProjectList() {
    projectList.innerHTML = projects.map(project => `
        <li class="project-item ${project.id === currentProjectId ? 'active' : ''}" 
            data-id="${project.id}" onclick="selectProject(${project.id})">
            <div class="project-icon">
                <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4"/>
                </svg>
            </div>
            <div class="project-info">
                <div class="project-name">${escapeHtml(project.name)}</div>
                <span class="project-status status-${project.status}">${project.status.replace('_', ' ')}</span>
            </div>
        </li>
    `).join('');
}

// Select Project
async function selectProject(projectId) {
    currentProjectId = projectId;
    currentChatSessionId = null;
    
    // Update UI
    document.querySelectorAll('.project-item').forEach(item => {
        item.classList.toggle('active', parseInt(item.dataset.id) === projectId);
    });
    
    try {
        const data = await apiRequest(`/projects/${projectId}`);
        const project = data.data;
        
        pageTitle.textContent = project.name;
        emptyState.classList.add('hidden');
        dashboard.classList.remove('hidden');
        
        renderMetrics(project);
        renderCharts(project);
        renderMetricsTable(project.all_metrics || []);
        await loadOrCreateChatSession(projectId);
        
    } catch (error) {
        console.error('Failed to load project:', error);
        showToast('Failed to load project details', 'error');
    }
}

// Render Metrics Cards
function renderMetrics(project) {
    const latest = project.metrics || [];
    
    const metricConfig = [
        { key: 'completion_rate', label: 'Completion', unit: '%', icon: 'check-circle', color: 'primary' },
        { key: 'budget_spent', label: 'Budget Spent', unit: 'USD', icon: 'dollar-sign', color: 'warning' },
        { key: 'team_velocity', label: 'Velocity', unit: 'pts/sprint', icon: 'trending-up', color: 'success' },
        { key: 'bug_count', label: 'Open Bugs', unit: '', icon: 'bug', color: 'danger' },
        { key: 'code_coverage', label: 'Code Coverage', unit: '%', icon: 'shield', color: 'primary' },
        { key: 'customer_satisfaction', label: 'Satisfaction', unit: '/5', icon: 'star', color: 'warning' },
    ];
    
    metricsGrid.innerHTML = metricConfig.map(config => {
        const metric = latest.find(m => m.metric_name === config.key);
        const value = metric ? formatMetricValue(metric.metric_value, config.unit) : '—';
        const trend = getTrend(project.all_metrics || [], config.key);
        
        return `
            <div class="metric-card">
                <div class="metric-header">
                    <span class="metric-name">${config.label}</span>
                    ${trend ? `<span class="metric-trend trend-${trend}">${trend === 'up' ? '↑' : '↓'}</span>` : ''}
                </div>
                <div class="metric-value">${value}<span class="metric-unit">${config.unit}</span></div>
                ${metric?.notes ? `<div class="metric-notes text-xs text-gray-500 mt-1">${escapeHtml(metric.notes)}</div>` : ''}
            </div>
        `;
    }).join('');
}

function getTrend(allMetrics, metricName) {
    const metricHistory = allMetrics
        .filter(m => m.metric_name === metricName)
        .sort((a, b) => new Date(a.recorded_date) - new Date(b.recorded_date));
    
    if (metricHistory.length < 2) return null;
    
    const latest = metricHistory[metricHistory.length - 1].metric_value;
    const previous = metricHistory[metricHistory.length - 2].metric_value;
    
    if (latest > previous) return 'up';
    if (latest < previous) return 'down';
    return 'neutral';
}

function formatMetricValue(value, unit) {
    if (unit === 'USD') {
        return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(value);
    }
    if (unit === '%' || unit === '/5') {
        return Number(value).toFixed(1);
    }
    return Number(value).toLocaleString();
}

// Render Charts
function renderCharts(project) {
    const allMetrics = project.all_metrics || [];
    const grouped = groupMetricsByDate(allMetrics);
    
    // Completion Rate Chart
    renderLineChart('completion-chart', grouped, 'completion_rate', 'Completion Rate (%)', '#2563eb');
    
    // Budget Chart
    renderBudgetChart('budget-chart', grouped, project.budget);
    
    // Velocity Chart
    renderLineChart('velocity-chart', grouped, 'team_velocity', 'Velocity (pts/sprint)', '#059669');
    
    // Radar Chart
    renderRadarChart('radar-chart', project.metrics || []);
}

function groupMetricsByDate(metrics) {
    const grouped = {};
    metrics.forEach(m => {
        if (!grouped[m.recorded_date]) grouped[m.recorded_date] = {};
        grouped[m.recorded_date][m.metric_name] = m.metric_value;
    });
    return Object.entries(grouped)
        .sort(([a], [b]) => new Date(a) - new Date(b))
        .map(([date, values]) => ({ date, ...values }));
}

function renderLineChart(canvasId, data, metricKey, label, color) {
    const ctx = document.getElementById(canvasId);
    if (!ctx) return;
    
    if (charts[canvasId]) charts[canvasId].destroy();
    
    const labels = data.map(d => formatDate(d.date));
    const values = data.map(d => d[metricKey] ?? null);
    
    charts[canvasId] = new Chart(ctx, {
        type: 'line',
        data: { labels, datasets: [{ label, data: values, borderColor: color, backgroundColor: color + '20', fill: true, tension: 0.3, pointRadius: 4, pointHoverRadius: 6 }] },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: metricKey !== 'customer_satisfaction' } } }
    });
}

function renderBudgetChart(canvasId, data, totalBudget) {
    const ctx = document.getElementById(canvasId);
    if (!ctx) return;
    
    if (charts[canvasId]) charts[canvasId].destroy();
    
    const labels = data.map(d => formatDate(d.date));
    const spent = data.map(d => d.budget_spent ?? null);
    const budgetLine = Array(labels.length).fill(totalBudget);
    
    charts[canvasId] = new Chart(ctx, {
        type: 'line',
        data: { 
            labels, 
            datasets: [
                { label: 'Budget', data: budgetLine, borderColor: '#94a3b8', borderDash: [5, 5], fill: false, pointRadius: 0 },
                { label: 'Spent', data: spent, borderColor: '#d97706', backgroundColor: '#d9770620', fill: true, tension: 0.3, pointRadius: 4 }
            ] 
        },
        options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true } } }
    });
}

function renderRadarChart(canvasId, metrics) {
    const ctx = document.getElementById(canvasId);
    if (!ctx) return;
    
    if (charts[canvasId]) charts[canvasId].destroy();
    
    const radarMetrics = [
        { key: 'completion_rate', label: 'Completion', max: 100 },
        { key: 'code_coverage', label: 'Coverage', max: 100 },
        { key: 'customer_satisfaction', label: 'Satisfaction', max: 5 },
        { key: 'deployment_frequency', label: 'Deploy Freq', max: 5 },
        { key: 'resource_utilization', label: 'Utilization', max: 100 },
    ];
    
    const labels = radarMetrics.map(m => m.label);
    const values = radarMetrics.map(m => {
        const metric = metrics.find(met => met.metric_name === m.key);
        if (!metric) return 0;
        return m.max === 5 ? (metric.metric_value / m.max) * 100 : metric.metric_value;
    });
    
    charts[canvasId] = new Chart(ctx, {
        type: 'radar',
        data: { labels, datasets: [{ label: 'Current', data: values, borderColor: '#2563eb', backgroundColor: '#2563eb20', pointBackgroundColor: '#2563eb' }] },
        options: { responsive: true, maintainAspectRatio: false, scales: { r: { beginAtZero: true, max: 100, ticks: { display: false } } }, plugins: { legend: { display: false } } }
    });
}

function formatDate(dateStr) {
    const date = new Date(dateStr);
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

// Render Metrics Table
function renderMetricsTable(metrics) {
    const grouped = {};
    metrics.forEach(m => {
        if (!grouped[m.metric_name]) grouped[m.metric_name] = [];
        grouped[m.metric_name].push(m);
    });
    
    metricsTableBody.innerHTML = Object.entries(grouped).map(([name, entries]) => {
        const latest = entries[0];
        const history = entries.slice(1, 4).map(e => `${e.metric_value} (${formatDate(e.recorded_date)})`).join(', ');
        return `
            <tr>
                <td class="metric-name-cell">${escapeHtml(name.replace(/_/g, ' '))}</td>
                <td class="metric-value-cell">${formatMetricValue(latest.metric_value, latest.metric_unit)}</td>
                <td>${escapeHtml(latest.metric_unit || '')}</td>
                <td>${formatDate(latest.recorded_date)}</td>
                <td class="text-sm text-gray-500">${escapeHtml(latest.notes || history || '—')}</td>
            </tr>
        `;
    }).join('');
}

// Chat Functions
async function loadOrCreateChatSession(projectId) {
    try {
        // Check for existing session
        const sessionsData = await apiRequest(`/chat?project_id=${projectId}`);
        const sessions = sessionsData.data || [];
        
        if (sessions.length > 0) {
            currentChatSessionId = sessions[0].session_id;
            await loadChatMessages(currentChatSessionId);
        } else {
            // Create new session
            await createChatSession(projectId);
        }
    } catch (error) {
        console.error('Failed to load chat session:', error);
    }
}

async function createChatSession(projectId) {
    try {
        const data = await apiRequest('/chat', {
            method: 'POST',
            body: JSON.stringify({ project_id: projectId })
        });
        currentChatSessionId = data.data.session_id;
        renderChatMessages([]);
    } catch (error) {
        console.error('Failed to create chat session:', error);
    }
}

async function loadChatMessages(sessionId) {
    try {
        const data = await apiRequest(`/chat/${sessionId}/messages`);
        renderChatMessages(data.data || []);
    } catch (error) {
        console.error('Failed to load chat messages:', error);
    }
}

function renderChatMessages(messages) {
    chatMessages.innerHTML = messages.map(msg => renderMessage(msg)).join('');
    scrollToBottom();
}

function renderMessage(msg) {
    const isUser = msg.role === 'user';
    const metadata = msg.metadata ? JSON.parse(msg.metadata) : {};
    const time = new Date(msg.created_at).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    
    let reasoningHtml = '';
    if (metadata.reasoning) {
        reasoningHtml = `
            <div class="message-reasoning">
                <button class="reasoning-toggle" onclick="toggleReasoning(this)">
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7"/></svg>
                    Show Reasoning
                </button>
                <div class="reasoning-content hidden">${escapeHtml(metadata.reasoning)}</div>
            </div>
        `;
    }
    
    let insightsHtml = '';
    if (metadata.insights?.length) {
        insightsHtml = `
            <div class="message-insights">
                <strong>Key Insights:</strong>
                <ul class="insights-list">${metadata.insights.map(i => `<li>${escapeHtml(i)}</li>`).join('')}</ul>
            </div>
        `;
    }
    
    let recommendationsHtml = '';
    if (metadata.recommendations?.length) {
        recommendationsHtml = `
            <div class="message-recommendations">
                <strong>Recommendations:</strong>
                <ul class="recommendations-list">${metadata.recommendations.map(r => `<li>${escapeHtml(r)}</li>`).join('')}</ul>
            </div>
        `;
    }
    
    return `
        <div class="message ${isUser ? 'user' : 'assistant'}">
            <div class="message-avatar">
                <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    ${isUser ? '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"/>' : '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z"/>'}
                </svg>
            </div>
            <div class="message-content">
                <div class="message-text">${escapeHtml(msg.content)}</div>
                ${reasoningHtml}
                ${insightsHtml}
                ${recommendationsHtml}
            </div>
        </div>
    `;
}

window.toggleReasoning = function(btn) {
    const content = btn.nextElementSibling;
    const isHidden = content.classList.toggle('hidden');
    btn.innerHTML = isHidden 
        ? `<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7"/></svg> Show Reasoning`
        : `<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7"/></svg> Hide Reasoning`;
};

async function handleChatSubmit(e) {
    e.preventDefault();
    
    const message = chatInput.value.trim();
    if (!message) return;
    
    if (!currentChatSessionId) {
        showToast('Please select a project first', 'warning');
        return;
    }
    
    // Disable input
    chatInput.value = '';
    chatInput.style.height = 'auto';
    chatInput.disabled = true;
    chatSubmit.disabled = true;
    typingIndicator.classList.remove('hidden');
    
    // Add user message immediately
    addMessageToChat('user', message);
    scrollToBottom();
    
    try {
        const data = await apiRequest(`/chat/${currentChatSessionId}/messages`, {
            method: 'POST',
            body: JSON.stringify({ message })
        });
        
        // Add AI response
        addMessageToChat('assistant', data.response, {
            reasoning: data.reasoning,
            insights: data.insights,
            recommendations: data.recommendations
        });
        
        // Update badge
        updateChatBadge();
        
    } catch (error) {
        console.error('Chat error:', error);
        addMessageToChat('assistant', 'Sorry, I encountered an error. Please try again.');
        showToast('Failed to get AI response', 'error');
    } finally {
        chatInput.disabled = false;
        chatSubmit.disabled = false;
        typingIndicator.classList.add('hidden');
        chatInput.focus();
    }
}

function addMessageToChat(role, content, metadata = {}) {
    const msg = {
        role,
        content,
        created_at: new Date().toISOString(),
        metadata: metadata.reasoning ? JSON.stringify(metadata) : null
    };
    
    const html = renderMessage(msg);
    chatMessages.insertAdjacentHTML('beforeend', html);
    scrollToBottom();
}

function scrollToBottom() {
    chatMessages.scrollTop = chatMessages.scrollHeight;
}

function updateChatBadge() {
    // Could implement unread count
    chatBadge.classList.add('hidden');
}

// Project Modal
function openProjectModal(project = null) {
    projectForm.reset();
    projectIdInput.value = '';
    modalTitle.textContent = project ? 'Edit Project' : 'New Project';
    
    if (project) {
        projectIdInput.value = project.id;
        document.getElementById('project-name').value = project.name;
        document.getElementById('project-description').value = project.description || '';
        document.getElementById('project-status').value = project.status;
        document.getElementById('project-budget').value = project.budget;
        document.getElementById('project-start-date').value = project.start_date || '';
        document.getElementById('project-end-date').value = project.end_date || '';
    }
    
    projectModal.classList.remove('hidden');
    document.getElementById('project-name').focus();
}

async function handleProjectSubmit(e) {
    e.preventDefault();
    
    const formData = new FormData(projectForm);
    const data = Object.fromEntries(formData);
    const id = data.id;
    delete data.id;
    
    // Convert numeric fields
    data.budget = parseFloat(data.budget) || 0;
    
    try {
        if (id) {
            await apiRequest(`/projects/${id}`, { method: 'PUT', body: JSON.stringify(data) });
            showToast('Project updated successfully');
        } else {
            const result = await apiRequest('/projects', { method: 'POST', body: JSON.stringify(data) });
            showToast('Project created successfully');
        }
        
        closeModals();
        await loadProjects();
        
    } catch (error) {
        console.error('Project save error:', error);
        showToast(error.message || 'Failed to save project', 'error');
    }
}

function closeModals() {
    projectModal.classList.add('hidden');
    reasoningModal.classList.add('hidden');
}

// AI Service Check
async function checkAIService() {
    try {
        const response = await fetch(`${AI_SERVICE_URL}/health`);
        const data = await response.json();
        if (!data.ai_available) {
            showToast('AI service not configured - add NVIDIA_API_KEY to ai-service/.env', 'warning', 10000);
        }
    } catch (error) {
        showToast('AI service not running - start Python service on port 5001', 'warning', 10000);
    }
}

// Utility Functions
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function showToast(message, type = 'info', duration = 4000) {
    // Simple toast implementation
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.style.cssText = `
        position: fixed; bottom: 1.5rem; right: 1.5rem; z-index: 1000;
        padding: 1rem 1.5rem; border-radius: var(--radius); box-shadow: var(--shadow-lg);
        background: var(--surface); border: 1px solid var(--border);
        animation: slideIn 0.3s ease; max-width: 350px;
    `;
    
    const colors = { success: '#059669', error: '#dc2626', warning: '#d97706', info: '#2563eb' };
    toast.style.borderLeftColor = colors[type] || colors.info;
    toast.style.borderLeftWidth = '4px';
    toast.textContent = message;
    
    document.body.appendChild(toast);
    
    setTimeout(() => {
        toast.style.animation = 'slideOut 0.3s ease';
        setTimeout(() => toast.remove(), 300);
    }, duration);
}

// Add toast animations
const style = document.createElement('style');
style.textContent = `
    @keyframes slideIn { from { opacity: 0; transform: translateX(100%); } to { opacity: 1; transform: translateX(0); } }
    @keyframes slideOut { from { opacity: 1; transform: translateX(0); } to { opacity: 0; transform: translateX(100%); } }
`;
document.head.appendChild(style);

// Handle window resize for charts
window.addEventListener('resize', () => {
    Object.values(charts).forEach(chart => chart?.resize());
});