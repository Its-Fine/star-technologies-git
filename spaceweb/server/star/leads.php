<?php
declare(strict_types=1);

function attachmentInfo(): ?array {
    $file=$_FILES['attachment']??null;
    if(!$file || $file['error']===UPLOAD_ERR_NO_FILE) return null;
    check($file['error']===UPLOAD_ERR_OK && is_uploaded_file($file['tmp_name']),'Не удалось загрузить файл.');
    if($file['size']>10485760) fail('Максимальный размер файла — 10 МБ.',413);
    check($file['size']>0,'Пустой файл.');
    $ext=strtolower(pathinfo($file['name'],PATHINFO_EXTENSION));
    $types=[
        'pdf'=>['application/pdf','%PDF-'],
        'doc'=>['application/msword',"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"],
        'xls'=>['application/vnd.ms-excel',"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"],
        'docx'=>['application/vnd.openxmlformats-officedocument.wordprocessingml.document',"PK\x03\x04"],
        'xlsx'=>['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',"PK\x03\x04"],
        'jpg'=>['image/jpeg',"\xff\xd8\xff"], 'jpeg'=>['image/jpeg',"\xff\xd8\xff"],
        'png'=>['image/png',"\x89PNG\r\n\x1a\n"], 'txt'=>['text/plain',''],
    ];
    check(isset($types[$ext]),'Допустимы PDF, DOC(X), XLS(X), TXT, JPG и PNG.');
    [$mime,$sig]=$types[$ext];
    $head=file_get_contents($file['tmp_name'],false,null,0,8192);
    check(str_starts_with($head,$sig) && ($ext!=='txt' || !str_contains($head,"\0")),
        'Содержимое файла не соответствует расширению.');
    $name=preg_replace('~[\x00-\x1f\x7f/\\\\"]~','_',basename($file['name']));
    check(mb_check_encoding($name,'UTF-8'));
    return ['path'=>$file['tmp_name'],'type'=>$mime,'size'=>$file['size'],'name'=>mb_substr($name,0,180,'UTF-8')];
}

function submitLead(): never {
    global $config;
    method('POST');
    $hour=intdiv(time(),3600);
    $bucket=hash_hmac('sha256',($_SERVER['REMOTE_ADDR']??'unknown').':'.$hour,$config['password']);
    run('INSERT INTO star_limits(bucket,hits,expires) VALUES(?,1,?) ON DUPLICATE KEY UPDATE hits=hits+1',
        [$bucket,($hour+2)*3600]);
    if(run('SELECT hits FROM star_limits WHERE bucket=?',[$bucket])->fetchColumn()>20)
        fail('Слишком много запросов. Попробуйте позже.',429);
    run('DELETE FROM star_limits WHERE expires<?',[time()]);
    check(empty($_POST['website']) && ($_POST['consent']??'')==='on','Подтвердите согласие на обработку данных.');
    $request=field($_POST,'requestKey',64,16);
    check((bool)preg_match('/^[a-zA-Z0-9-]+$/D',$request));
    $email=field($_POST,'email',180,5);
    check((bool)filter_var($email,FILTER_VALIDATE_EMAIL),'Укажите корректную рабочую почту.');
    $currency=field($_POST,'currency',3);
    check(in_array($currency,['USD','RUB'],true));
    $contact=[field($_POST,'name',100,2),field($_POST,'company',160),$email,
        field($_POST,'phone',40),field($_POST,'location',160),field($_POST,'message',6000,10),
        field($_POST,'product',200),$currency];
    $find=fn()=>run('SELECT id FROM star_leads WHERE request_key=?',[$request])->fetchColumn();
    if($existing=$find()) respond(['id'=>$existing]);
    $file=attachmentInfo();
    $id='ST-'.gmdate('Ymd').'-'.strtoupper(bin2hex(random_bytes(6)));
    db()->beginTransaction();
    try {
        run('INSERT INTO star_leads (id,request_key,name,company,email,phone,location,message,product,currency,
            created_at,consent_version,attachment_name,attachment_type,attachment_size,crm_status)
            VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
            [$id,$request,...$contact,nowMs(),'spaceweb-v1',$file['name']??null,$file['type']??null,
             $file['size']??null,$config['crm_url']!==''?'pending':'disabled']);
        // Keep individual SQL statements small even when a proposal contains a 10 MB document.
        if($file) {
            $input=fopen($file['path'],'rb');
            $bytes=0;
            for($part=0;!feof($input);$part++){
                $chunk=fread($input,262144);
                if(!$chunk) break;
                run('INSERT INTO star_files(lead_id,part,content) VALUES(?,?,?)',[$id,$part,$chunk]);
                $bytes+=strlen($chunk);
            }
            fclose($input);
            if($bytes!==$file['size']) throw new RuntimeException('attachment');
        }
        db()->commit();
    } catch(Throwable $e) {
        if(db()->inTransaction()) db()->rollBack();
        if($existing=$find()) respond(['id'=>$existing]);
        throw $e;
    }
    if($config['crm_url']!=='') forwardLead($id);
    respond(['id'=>$id],201);
}

function listLeads(): never {
    requireRole();
    method('GET');
    $before=(int)($_GET['before']??PHP_INT_MAX);
    $rows=run('SELECT id,name,company,email,phone,location,message,product,currency,created_at,
        consent_version,attachment_name,attachment_type,attachment_size,crm_status
        FROM star_leads WHERE created_at<? ORDER BY created_at DESC,id DESC LIMIT 100',[$before])->fetchAll();
    foreach($rows as &$row) {
        $row['created_at']=(int)$row['created_at'];
        $row['hasAttachment']=($row['attachment_size']??0)>0;
    }
    respond(['leads'=>$rows,'nextBefore'=>count($rows)===100?$rows[99]['created_at']:null]);
}
function downloadFile(string $id): never {
    requireRole();
    method('GET');
    $f=run('SELECT attachment_name,attachment_type,attachment_size FROM star_leads WHERE id=?',[$id])->fetch();
    if(empty($f['attachment_size'])) fail('Файл не найден.',404);
    $parts=run('SELECT content FROM star_files WHERE lead_id=? ORDER BY part',[$id]);
    header('Content-Type: application/octet-stream');
    header('Content-Disposition: attachment; filename*=UTF-8\'\''.rawurlencode($f['attachment_name']));
    header('Content-Length: '.$f['attachment_size']);
    header("Content-Security-Policy: sandbox");
    while($part=$parts->fetch()) echo $part['content'];
    exit;
}
function forwardLead(string $id): bool {
    global $config;
    $lead=run('SELECT * FROM star_leads WHERE id=?',[$id])->fetch();
    if(!$lead) fail('Заявка не найдена.',404);
    if($lead['crm_status']==='sent') return true;
    unset($lead['request_key']);
    $url=$config['crm_url'];
    $ok=false;
    try {
        if(function_exists('curl_init') && str_starts_with($url,'https://')){
            $headers=['Content-Type: application/json','Idempotency-Key: '.$id];
            if($config['crm_token']!=='') $headers[]='Authorization: Bearer '.$config['crm_token'];
            $ch=curl_init($url);
            curl_setopt_array($ch,[CURLOPT_HTTPHEADER=>$headers,CURLOPT_POST=>true,CURLOPT_FOLLOWLOCATION=>false,
                CURLOPT_TIMEOUT=>4,CURLOPT_RETURNTRANSFER=>true,CURLOPT_POSTFIELDS=>json_encode([
                    'source'=>'star-technologies','lead'=>$lead,
                    'attachmentDownloadPath'=>$lead['attachment_size']?'/api/admin/leads/'.$id.'/attachment':null
                ],JSON_THROW_ON_ERROR)]);
            $result=curl_exec($ch);
            $status=curl_getinfo($ch,CURLINFO_RESPONSE_CODE);
            $ok=$result!==false && $status>=200 && $status<300;
        }
    } catch (Throwable) { $ok=false; }
    run('UPDATE star_leads SET crm_status=? WHERE id=?',[$ok?'sent':'error',$id]);
    return $ok;
}
