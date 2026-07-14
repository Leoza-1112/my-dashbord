<?php
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/helpers.php';

cors();

$method = $_SERVER['REQUEST_METHOD'];
$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
$pathParts = explode('/', trim($path, '/'));
$resource = $pathParts[count($pathParts) - 1];
$projectId = is_numeric($resource) ? (int)$resource : null;

switch ($method) {
    case 'GET':
        if ($projectId) {
            getProject($projectId);
        } else {
            getProjects();
        }
        break;
    case 'POST':
        createProject();
        break;
    case 'PUT':
        if ($projectId) {
            updateProject($projectId);
        } else {
            jsonError('Project ID required', 400);
        }
        break;
    case 'DELETE':
        if ($projectId) {
            deleteProject($projectId);
        } else {
            jsonError('Project ID required', 400);
        }
        break;
    default:
        jsonError('Method not allowed', 405);
}

function getProjects() {
    $db = db();
    $status = $_GET['status'] ?? null;
    
    $sql = "SELECT p.*, 
            (SELECT COUNT(*) FROM project_metrics WHERE project_id = p.id) as metrics_count,
            (SELECT metric_value FROM project_metrics WHERE project_id = p.id AND metric_name = 'completion_rate' ORDER BY recorded_date DESC LIMIT 1) as latest_completion,
            (SELECT metric_value FROM project_metrics WHERE project_id = p.id AND metric_name = 'budget_spent' ORDER BY recorded_date DESC LIMIT 1) as latest_budget_spent
            FROM projects p";
    
    $params = [];
    if ($status) {
        $sql .= " WHERE p.status = ?";
        $params[] = $status;
    }
    $sql .= " ORDER BY p.updated_at DESC";
    
    $projects = $db->fetchAll($sql, $params);
    jsonSuccess($projects);
}

function getProject($id) {
    $db = db();
    
    $project = $db->fetchOne("SELECT * FROM projects WHERE id = ?", [$id]);
    if (!$project) {
        jsonError('Project not found', 404);
    }
    
    $metrics = $db->fetchAll(
        "SELECT * FROM project_metrics WHERE project_id = ? ORDER BY recorded_date DESC, metric_name",
        [$id]
    );
    
    $latestMetrics = [];
    foreach ($metrics as $m) {
        if (!isset($latestMetrics[$m['metric_name']])) {
            $latestMetrics[$m['metric_name']] = $m;
        }
    }
    
    $project['metrics'] = array_values($latestMetrics);
    $project['all_metrics'] = $metrics;
    
    jsonSuccess($project);
}

function createProject() {
    $input = getInput();
    validateRequired($input, ['name']);
    
    $db = db();
    $sql = "INSERT INTO projects (name, description, status, start_date, end_date, budget) 
            VALUES (?, ?, ?, ?, ?, ?)";
    $params = [
        $input['name'],
        $input['description'] ?? null,
        $input['status'] ?? 'planning',
        $input['start_date'] ?? null,
        $input['end_date'] ?? null,
        $input['budget'] ?? 0
    ];
    
    $db->query($sql, $params);
    $id = $db->lastInsertId();
    
    $project = $db->fetchOne("SELECT * FROM projects WHERE id = ?", [$id]);
    jsonSuccess($project, 'Project created successfully', 201);
}

function updateProject($id) {
    $db = db();
    $existing = $db->fetchOne("SELECT * FROM projects WHERE id = ?", [$id]);
    if (!$existing) {
        jsonError('Project not found', 404);
    }
    
    $input = getInput();
    $allowedFields = ['name', 'description', 'status', 'start_date', 'end_date', 'budget'];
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
    $sql = "UPDATE projects SET " . implode(', ', $updates) . " WHERE id = ?";
    $db->query($sql, $params);
    
    $project = $db->fetchOne("SELECT * FROM projects WHERE id = ?", [$id]);
    jsonSuccess($project, 'Project updated successfully');
}

function deleteProject($id) {
    $db = db();
    $existing = $db->fetchOne("SELECT * FROM projects WHERE id = ?", [$id]);
    if (!$existing) {
        jsonError('Project not found', 404);
    }
    
    $db->query("DELETE FROM projects WHERE id = ?", [$id]);
    jsonSuccess(null, 'Project deleted successfully');
}