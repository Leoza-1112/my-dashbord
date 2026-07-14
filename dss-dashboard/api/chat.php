<?php
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/helpers.php';

cors();

$method = $_SERVER['REQUEST_METHOD'];
$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
$pathParts = explode('/', trim($path, '/'));
$sessionId = null;

// Extract session_id from path like /chat/abc123 or /chat/abc123/messages
if (count($pathParts) >= 2 && $pathParts[0] === 'chat') {
    $sessionId = $pathParts[1];
}

switch ($method) {
    case 'GET':
        if ($sessionId && isset($pathParts[2]) && $pathParts[2] === 'messages') {
            getChatMessages($sessionId);
        } elseif ($sessionId) {
            getChatSession($sessionId);
        } else {
            getChatSessions();
        }
        break;
    case 'POST':
        if ($sessionId && isset($pathParts[2]) && $pathParts[2] === 'messages') {
            sendChatMessage($sessionId);
        } else {
            createChatSession();
        }
        break;
    case 'DELETE':
        if ($sessionId) {
            deleteChatSession($sessionId);
        } else {
            jsonError('Session ID required', 400);
        }
        break;
    default:
        jsonError('Method not allowed', 405);
}

function getChatSessions() {
    $db = db();
    $projectId = isset($_GET['project_id']) ? (int)$_GET['project_id'] : null;
    
    $sql = "SELECT cs.*, p.name as project_name 
            FROM chat_sessions cs
            LEFT JOIN projects p ON cs.project_id = p.id";
    $params = [];
    
    if ($projectId) {
        $sql .= " WHERE cs.project_id = ?";
        $params[] = $projectId;
    }
    $sql .= " ORDER BY cs.updated_at DESC LIMIT 50";
    
    $sessions = $db->fetchAll($sql, $params);
    jsonSuccess($sessions);
}

function getChatSession($sessionId) {
    $db = db();
    $session = $db->fetchOne(
        "SELECT cs.*, p.name as project_name FROM chat_sessions cs LEFT JOIN projects p ON cs.project_id = p.id WHERE cs.session_id = ?",
        [$sessionId]
    );
    if (!$session) {
        jsonError('Chat session not found', 404);
    }
    jsonSuccess($session);
}

function getChatMessages($sessionId) {
    $db = db();
    $session = $db->fetchOne("SELECT * FROM chat_sessions WHERE session_id = ?", [$sessionId]);
    if (!$session) {
        jsonError('Chat session not found', 404);
    }
    
    $limit = isset($_GET['limit']) ? (int)$_GET['limit'] : 100;
    $offset = isset($_GET['offset']) ? (int)$_GET['offset'] : 0;
    
    $messages = $db->fetchAll(
        "SELECT * FROM chat_messages WHERE session_id = ? ORDER BY created_at ASC LIMIT ? OFFSET ?",
        [$sessionId, $limit, $offset]
    );
    
    jsonSuccess($messages);
}

function createChatSession() {
    $input = getInput();
    $projectId = isset($input['project_id']) ? (int)$input['project_id'] : null;
    $title = $input['title'] ?? 'New Conversation';
    
    $db = db();
    
    if ($projectId) {
        $project = $db->fetchOne("SELECT id FROM projects WHERE id = ?", [$projectId]);
        if (!$project) {
            jsonError('Project not found', 404);
        }
    }
    
    $sessionId = bin2hex(random_bytes(32));
    $sql = "INSERT INTO chat_sessions (session_id, project_id, title) VALUES (?, ?, ?)";
    $db->query($sql, [$sessionId, $projectId, $title]);
    
    $session = $db->fetchOne("SELECT * FROM chat_sessions WHERE session_id = ?", [$sessionId]);
    jsonSuccess($session, 'Chat session created', 201);
}

function sendChatMessage($sessionId) {
    $db = db();
    $session = $db->fetchOne("SELECT * FROM chat_sessions WHERE session_id = ?", [$sessionId]);
    if (!$session) {
        jsonError('Chat session not found', 404);
    }
    
    $input = getInput();
    validateRequired($input, ['message']);
    
    $userMessage = $input['message'];
    
    // Save user message
    $db->query(
        "INSERT INTO chat_messages (session_id, role, content) VALUES (?, 'user', ?)",
        [$sessionId, $userMessage]
    );
    
    // Get chat history for context
    $history = $db->fetchAll(
        "SELECT role, content FROM chat_messages WHERE session_id = ? ORDER BY created_at ASC LIMIT 20",
        [$sessionId]
    );
    
    // Get project data if associated
    $projectData = null;
    $metrics = [];
    if ($session['project_id']) {
        $projectData = $db->fetchOne("SELECT * FROM projects WHERE id = ?", [$session['project_id']]);
        $metrics = $db->fetchAll(
            "SELECT m1.* FROM project_metrics m1
             INNER JOIN (
               SELECT project_id, metric_name, MAX(recorded_date) as max_date
               FROM project_metrics WHERE project_id = ?
               GROUP BY project_id, metric_name
             ) m2 ON m1.project_id = m2.project_id AND m1.metric_name = m2.metric_name AND m1.recorded_date = m2.max_date",
            [$session['project_id']]
        );
    }
    
    // Call AI service
    $aiResponse = callAIService($userMessage, $history, $projectData, $metrics);
    
    // Save assistant response
    $metadata = [
        'reasoning' => $aiResponse['reasoning'] ?? null,
        'insights' => $aiResponse['insights'] ?? [],
        'recommendations' => $aiResponse['recommendations'] ?? [],
        'model' => 'deepseek-ai/deepseek-v4-flash'
    ];
    
    $db->query(
        "INSERT INTO chat_messages (session_id, role, content, metadata) VALUES (?, 'assistant', ?, ?)",
        [$sessionId, $aiResponse['analysis'], json_encode($metadata)]
    );
    
    // Update session timestamp
    $db->query("UPDATE chat_sessions SET updated_at = CURRENT_TIMESTAMP WHERE session_id = ?", [$sessionId]);
    
    // Update session title if it's the first exchange
    if ($session['title'] === 'New Conversation') {
        $newTitle = substr($userMessage, 0, 50) . (strlen($userMessage) > 50 ? '...' : '');
        $db->query("UPDATE chat_sessions SET title = ? WHERE session_id = ?", [$newTitle, $sessionId]);
    }
    
    jsonSuccess([
        'response' => $aiResponse['analysis'],
        'reasoning' => $aiResponse['reasoning'] ?? null,
        'insights' => $aiResponse['insights'] ?? [],
        'recommendations' => $aiResponse['recommendations'] ?? []
    ]);
}

function callAIService($userMessage, $history, $projectData, $metrics) {
    $config = require __DIR__ . '/config.php';
    $aiUrl = $config['ai_service']['url'] . '/analyze';
    $timeout = $config['ai_service']['timeout'];
    
    $payload = [
        'user_message' => $userMessage,
        'chat_history' => $history,
        'project_data' => $projectData,
        'metrics' => $metrics
    ];
    
    $ch = curl_init($aiUrl);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => json_encode($payload),
        CURLOPT_HTTPHEADER => [
            'Content-Type: application/json',
            'Accept: application/json'
        ],
        CURLOPT_TIMEOUT => $timeout,
        CURLOPT_CONNECTTIMEOUT => 10
    ]);
    
    $response = curl_exec($ch);
    $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $error = curl_error($ch);
    curl_close($ch);
    
    if ($error) {
        error_log("AI Service connection error: $error");
        return [
            'analysis' => "I'm unable to connect to the AI analysis service. Please ensure the Python AI service is running on localhost:5001.",
            'reasoning' => null,
            'insights' => [],
            'recommendations' => []
        ];
    }
    
    if ($httpCode !== 200) {
        error_log("AI Service HTTP $httpCode: $response");
        return [
            'analysis' => "The AI service returned an error (HTTP $httpCode). Please try again later.",
            'reasoning' => null,
            'insights' => [],
            'recommendations' => []
        ];
    }
    
    $data = json_decode($response, true);
    if (!$data || !isset($data['analysis'])) {
        error_log("AI Service invalid response: $response");
        return [
            'analysis' => "Received an invalid response from the AI service.",
            'reasoning' => null,
            'insights' => [],
            'recommendations' => []
        ];
    }
    
    return $data;
}

function deleteChatSession($sessionId) {
    $db = db();
    $session = $db->fetchOne("SELECT * FROM chat_sessions WHERE session_id = ?", [$sessionId]);
    if (!$session) {
        jsonError('Chat session not found', 404);
    }
    
    $db->query("DELETE FROM chat_sessions WHERE session_id = ?", [$sessionId]);
    jsonSuccess(null, 'Chat session deleted');
}