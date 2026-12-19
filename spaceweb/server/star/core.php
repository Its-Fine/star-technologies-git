<?php
declare(strict_types=1);

function respond(array $value, int $status=200): never {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($value, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}
function fail(string $text, int $status=400): never { respond(['error'=>$text],$status); }
function check(bool $ok, string $text='Проверьте данные формы.'): void {
    if (!$ok) fail($text);
}
function method(string ...$allowed): void {
    if (!in_array($_SERVER['REQUEST_METHOD'],$allowed,true)) fail('Метод не поддерживается.',405);
}
function nowMs(): int { return (int)floor(microtime(true)*1000); }
function db(): PDO {
    global $config;
    static $db;
    if (isset($db)) return $db;
    $dsn = sprintf('mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4',
        $config['host'],$config['port'],$config['database']);
    $db = new PDO($dsn,$config['user'],$config['password'],[
        PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES=>false,
        PDO::MYSQL_ATTR_MULTI_STATEMENTS=>false,
    ]);
    // Provision only a new database. Existing tables are never dropped or reset.
    try {
        $db->query('SELECT 1 FROM star_settings LIMIT 1');
    } catch (PDOException $e) {
        if ($e->getCode() !== '42S02') throw $e;
        foreach (explode(';',file_get_contents(__DIR__.'/schema.sql')) as $sql) {
            if (trim($sql)!=='') $db->exec($sql);
        }
    }
    return $db;
}
function run(string $sql, array $params=[]): PDOStatement {
    $q=db()->prepare($sql);
    $q->execute($params);
    return $q;
}
function role(): ?string {
    global $config, $site;
    $key=$_SERVER['HTTP_X_STAR_KEY']??'';
    if (strlen($key)<32 || strlen($key)>256) return null;
    $hash=hash('sha256',$key);
    if(hash_equals($config['owner_hash'] ?: $site['hashes']['ADMIN'],$hash)) return 'owner';
    if(hash_equals($config['editor_hash'] ?: $site['hashes']['CATALOG'],$hash)) return 'editor';
    return null;
}
function requireRole(bool $onlyOwner=true): string {
    $role=role();
    if(!$role || ($onlyOwner && $role!=='owner')) fail('Нет доступа. Проверьте ключ.',401);
    return $role;
}
function field(array $data,string $key,int $max,int $min=0): string {
    $s=$data[$key]??'';
    check(is_string($s) && mb_check_encoding($s,'UTF-8'));
    $s=trim($s);
    $len=mb_strlen($s,'UTF-8');
    check($len>=$min && $len<=$max);
    return $s;
}
function parseObject(string $raw): array {
    $data=json_decode($raw,true,32);
    check(is_array($data),'Не удалось прочитать данные.');
    return $data;
}
function rate(): ?float {
    $r=run("SELECT value FROM star_settings WHERE name='usd_rub'")->fetchColumn();
    return is_numeric($r) && $r>0 && $r<=100000 ? (float)$r : null;
}
function settings(): never {
    global $config;
    requireRole();
    method('GET','PUT','POST');
    if($_SERVER['REQUEST_METHOD']!=='GET'){
        $new=parseObject(file_get_contents('php://input'))['usdRub']??null;
        check(is_numeric($new) && $new>0 && $new<=100000,'Проверьте курс доллара.');
        run("INSERT INTO star_settings (name,value) VALUES ('usd_rub',?) ON DUPLICATE KEY UPDATE value=?",[$new,$new]);
    }
    respond(['usdRub'=>rate(),'crmConfigured'=>$config['crm_url']!=='']);
}
