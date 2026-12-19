<?php
declare(strict_types=1);
ini_set('display_errors','0');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: strict-origin-when-cross-origin');
header('X-Frame-Options: SAMEORIGIN');
header('Cache-Control: no-store');
$root=dirname(__DIR__).'/star';
require $root.'/core.php';
set_exception_handler(static function(Throwable $e): never {
    error_log('STAR '.get_class($e).' '.$e->getCode().' '.basename($e->getFile()).':'.$e->getLine());
    fail('Сервис временно недоступен. Проверьте конфигурацию сайта и подключение к базе данных.',503);
});
if(!is_file($root.'/config.php')) fail('Для запуска сайта заполните star/config.php по инструкции.',503);
$config=require $root.'/config.php';
$site=json_decode(file_get_contents($root.'/site.json'),true,64,JSON_THROW_ON_ERROR);
require $root.'/equipment.php';
require $root.'/leads.php';

$origin=rtrim($config['origin'],'/');
$path=rtrim(explode('?',$_SERVER['REQUEST_URI'],2)[0],'/') ?: '/';
$verb=$_SERVER['REQUEST_METHOD'];
if(isset($_SERVER['HTTP_ORIGIN']) && $_SERVER['HTTP_ORIGIN']!==$origin
    && (!in_array($verb,['GET','HEAD'],true) || str_starts_with($path,'/api/admin/')))
    fail('Проверьте адрес сайта в настройках.',403);
if((int)($_SERVER['CONTENT_LENGTH']??0)>10551296) fail('Максимальный размер файла — 10 МБ.',413);
if($verb==='POST' && empty($_POST) && empty($_FILES) && str_starts_with($_SERVER['CONTENT_TYPE']??'','multipart/form-data'))
    fail('Проверьте размер файла и лимит загрузки на сервере.',413);

switch($path){
    case '/api/config': method('GET'); respond(['usdRub'=>rate()]);
    case '/api/leads': submitLead();
    case '/api/admin/equipment': manageEquipment();
    case '/api/admin/leads': listLeads();
    case '/api/admin/settings': settings();
}
if(preg_match('~^/api/equipment-photo/([a-z0-9-]{1,90})$~D',$path,$m)){
    method('GET','HEAD'); photo($m[1]);
}
if(preg_match('~^/api/admin/leads/([A-Za-z0-9-]{1,80})/(attachment|retry)$~D',$path,$m)){
    if($m[2]==='attachment') downloadFile($m[1]);
    requireRole();
    method('POST');
    if(!$config['crm_url']) fail('CRM ещё не подключена.',503);
    respond(['sent'=>forwardLead($m[1])]);
}
if(str_starts_with($path,'/api/')) fail('Не найдено.',404);
method('GET','HEAD');
require $root.'/pages.php';
