<?php
// API Configuration
return [
    'db' => [
        'host' => '127.0.0.1',
        'name' => 'database_riraphobworks_dss_dashbord_valpha',
        'user' => 'root',
        'pass' => '',
        'charset' => 'utf8mb4'
    ],
    'ai_service' => [
        'url' => 'http://localhost:5001',
        'timeout' => 120
    ],
    'cors' => [
        'allowed_origins' => ['*'],
        'allowed_methods' => ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
        'allowed_headers' => ['Content-Type', 'Authorization', 'X-Requested-With']
    ]
];