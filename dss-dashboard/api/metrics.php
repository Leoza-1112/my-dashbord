<?php
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/helpers.php';

cors();

$method = $_SERVER['REQUEST_METHOD'];
$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
$pathParts = explode('/', trim($path, '/'));
$projectId = null;

// Extract project_id from path like /api/projects/1/metrics or /api/metrics?project_id=1
if (isset($pathParts[2]) && $pathParts[1] === 'projects' && is_numeric($pathParts[2])) {
    $projectId = (int)$pathParts[2];
} elseif (isset($_GET['project_id'])) {
    $projectId = (int)$_GET['project_id'];
}

switch ($method) {
    case 'GET':
        if ($projectId) {
            getMetrics($projectId);
        } else {
            jsonError('Project ID required', 400);
        }
        break;
    case 'POST':
        createMetric();
        break;
    case 'PUT':
        if (isset($pathParts[3]) && is_numeric($pathParts[3])) {
            updateMetric((int)$pathParts[3]);
        } else {
            jsonError('Metric ID required', 400);
        }
        break;
    case 'DELETE':
        if (isset($pathParts[3]) && is_numeric($pathParts[3])) {
            deleteMetric((int)$pathParts[3]);
        } else {
            jsonError('Metric ID required', 400);
        }
        break;
    default:
        jsonError('Method not allowed', 405);
}

function getMetrics($projectId) {
    $db = db();
    
    // Verify project exists
    $project = $db->fetchOne("SELECT id FROM projects WHERE id = ?", [$projectId]);
    if (!$project) {
        jsonError('Project not found', 404);
    }
    
    $metricName = $_GET['metric_name'] ?? null;
    $startDate = $_GET['start_date'] ?? null;
    $endDate = $_GET['end_date'] ?? null;
    $limit = isset($_GET['limit']) ? (int)$_GET['limit'] : 100;
    
    $sql = "SELECT * FROM project_metrics WHERE project_id = ?";
    $params = [$projectId];
    
    if ($metricName) {
        $sql .= " AND metric_name = ?";
        $params[] = $metricName;
    }
    if ($startDate) {
        $sql .= " AND recorded_date >= ?";
        $params[] = $startDate;
    }
    if ($endDate) {
        $sql .= " AND recorded_date <= ?";
        $params[] = $endDate;
    }
    
    $sql .= " ORDER BY recorded_date DESC, metric_name LIMIT ?";
    $params[] = $limit;
    
    $metrics = $db->fetchAll($sql, $params);
    
    // Also get latest values for each metric type (for dashboard cards)
    $latestSql = "SELECT m1.* FROM project_metrics m1
                  INNER JOIN (
                    SELECT project_id, metric_name, MAX(recorded_date) as max_date
                    FROM project_metrics
                    WHERE project_id = ?
                    GROUP BY project_id, metric_name
                  ) m2 ON m1.project_id = m2.project_id AND m1.metric_name = m2.metric_name AND m1.recorded_date = m2.max_date";
    $latestMetrics = $db->fetchAll($latestSql, [$projectId]);
    
    jsonSuccess([
        'metrics' => $metrics,
        'latest' => $latestMetrics
    ]);
}

function createMetric() {
    $input = getInput();
    validateRequired($input, ['project_id', 'metric_name', 'metric_value', 'recorded_date']);
    
    $db = db();
    
    // Verify project exists
    $project = $db->fetchOne("SELECT id FROM projects WHERE id = ?", [$input['project_id']]);
    if (!$project) {
        jsonError('Project not found', 404);
    }
    
    $sql = "INSERT INTO project_metrics (project_id, metric_name, metric_value, metric_unit, recorded_date, notes) 
            VALUES (?, ?, ?, ?, ?, ?)";
    $params = [
        $input['project_id'],
        $input['metric_name'],
        $input['metric_value'],
        $input['metric_unit'] ?? null,
        $input['recorded_date'],
        $input['notes'] ?? null
    ];
    
    $db->query($sql, $params);
    $id = $db->lastInsertId();
    
    $metric = $db->fetchOne("SELECT * FROM project_metrics WHERE id = ?", [$id]);
    jsonSuccess($metric, 'Metric created successfully', 201);
}

function updateMetric($id) {
    $db = db();
    $existing = $db->fetchOne("SELECT * FROM project_metrics WHERE id = ?", [$id]);
    if (!$existing) {
        jsonError('Metric not found', 404);
    }
    
    $input = getInput();
    $allowedFields = ['metric_name', 'metric_value', 'metric_unit', 'recorded_date', 'notes'];
    $updates = [];
    $params = [];
    
    foreach ($allowedFields as $field) {
        if (isset($input[$field])) {
            $updates[] = "$field = ?";
            $params[] = $input[$field];
        }
    }
    
    if (empty($updates)) {
        jsonError('No valid fields to update', 400);
    }
    
    $params[] = $id;
    $sql = "UPDATE project_metrics SET " . implode(', ', $updates) . " WHERE id = ?";
    $db->query($sql, $params);
    
    $metric = $db->fetchOne("SELECT * FROM project_metrics WHERE id = ?", [$id]);
    jsonSuccess($metric, 'Metric updated successfully');
}

function deleteMetric($id) {
    $db = db();
    $existing = $db->fetchOne("SELECT * FROM project_metrics WHERE id = ?", [$id]);
    if (!$existing) {
        jsonError('Metric not found', 404);
    }
    
    $db->query("DELETE FROM project_metrics WHERE id = ?", [$id]);
    jsonSuccess(null, 'Metric deleted successfully');
}