<?php
// API Router - routes requests to appropriate handlers
$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
$path = trim($path, '/');

// Remove base path if present (e.g., /dss-dashboard/api/)
$basePath = 'dss-dashboard/api';
if (strpos($path, $basePath) === 0) {
    $path = substr($path, strlen($basePath));
}
$path = trim($path, '/');

$pathParts = explode('/', $path);
$resource = $pathParts[0] ?? '';

switch ($resource) {
    case 'projects':
        require_once __DIR__ . '/projects.php';
        break;
    case 'metrics':
        require_once __DIR__ . '/metrics.php';
        break;
    case 'chat':
        require_once __DIR__ . '/chat.php';
        break;
    case '':
    case 'health':
        // Health check endpoint
        require_once __DIR__ . '/helpers.php';
        cors();
        jsonSuccess(['status' => 'ok', 'service' => 'DSS Dashboard API']);
        break;
    default:
        require_once __DIR__ . '/helpers.php';
        cors();
        jsonError('Not found', 404);
}