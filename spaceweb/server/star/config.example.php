<?php
// Скопируйте в config.php рядом с этим файлом. Пароль не публикуйте.
return [
    'host' => 'localhost',
    'port' => 3306,
    'database' => 'ИМЯ_БАЗЫ',
    'user' => 'ИМЯ_ПОЛЬЗОВАТЕЛЯ',
    'password' => 'ПАРОЛЬ_БАЗЫ',
    'origin' => 'https://star-dc.ru',
    'indexing' => false,
    'crm_url' => '',
    'crm_token' => '',
    // Необязательные SHA-256 вместо значений из сборки. Не вставляйте сюда ключи.
    'owner_hash' => '',
    'editor_hash' => '',
];
