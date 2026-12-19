<?php
declare(strict_types=1);

function esc(string $s): string {
    return htmlspecialchars($s,ENT_QUOTES|ENT_SUBSTITUTE,'UTF-8');
}
if($path==='/robots.txt') {
    header('Content-Type: text/plain; charset=utf-8');
    echo "User-agent: *\n", $config['indexing'] ? "Allow: /\nDisallow: /admin\nDisallow: /api/\nDisallow: /privacy" : 'Disallow: /';
    echo "\nSitemap: ".$origin."/sitemap.xml\n";
    exit;
}
if($path==='/sitemap.xml') {
    header('Content-Type: application/xml; charset=utf-8');
    $links=array_diff(array_keys($site['titles']),['/admin','/privacy']);
    foreach(inventory() as $item) $links[]='/catalog/'.$item['id'];
    echo '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">';
    foreach($links as $link) echo '<url><loc>'.esc($origin.$link).'</loc></url>';
    echo '</urlset>';
    exit;
}
$usesCrm=$config['crm_url']!=='';
$data=['usesCrm'=>$usesCrm];
$title=$site['titles'][$path]??null;
$description=$site['description'];
$body=$site['html'][$path]??'';
if($path==='/privacy' && $usesCrm) $body=$site['privacyCrm'];
if($path==='/catalog'){
    $data['items']=inventory();
    $body='<main id="main" class="container section"><h1>Каталог оборудования</h1><ul>';
    foreach($data['items'] as $item) {
        $body.='<li><a href="/catalog/'.esc($item['id']).'">'.esc($item['name']).'</a></li>';
    }
    $body.='</ul></main>';
} elseif(preg_match('~^/catalog/([a-z0-9-]{1,90})$~D',$path,$m)){
    $data['items']=inventory(false,$m[1]);
    if($p=$data['items'][0]??null){
        $title=$p['name'];$description=$p['description'];
        $body='<main id="main" class="container section"><a href="/catalog">Каталог</a><h1>'.esc($title).
            '</h1><p>'.esc($description).'</p><dl>';
        foreach($p['specs'] as $spec) $body.='<dt>'.esc($spec['label']).'</dt><dd>'.esc($spec['value']).'</dd>';
        $body.='</dl></main>';
    }
}
if($title===null){
    http_response_code(404);
    $path='/404';$title='Страница не найдена';$body=$site['html']['/404'];
}
$data['path']=$path;
$rev=$site['rev'];
$title=$path==='/' ? 'STAR Technologies — '.$title : $title.' | STAR Technologies';
$robots=$config['indexing'] && !in_array($path,['/admin','/404','/privacy'],true) ? 'index,follow' : 'noindex,nofollow';
header('Content-Type: text/html; charset=utf-8');
?>
<!doctype html>
<html lang="ru"><head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title><?=esc($title)?></title>
<meta name="robots" content="<?=$robots?>">
<meta name="description" content="<?=esc($description)?>">
<link rel="canonical" href="<?=esc($origin.$path)?>">
<meta property="og:type" content="website">
<meta property="og:title" content="<?=esc($title)?>">
<meta property="og:description" content="<?=esc($description)?>">
<meta property="og:image" content="<?=esc($origin)?>/images/og.png">
<link rel="icon" href="/favicon.svg">
<link rel="stylesheet" href="/site.css?v=<?=$rev?>">
<script id="page-data" type="application/json"><?=json_encode($data,JSON_THROW_ON_ERROR|JSON_HEX_TAG|JSON_HEX_AMP|JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES)?></script>
<script defer src="/site.js?v=<?=$rev?>"></script>
</head><body>
<div id="root"><?=$body?></div>
<noscript>Для работы с формами, фильтрами и панелью сайта включите JavaScript.</noscript>
</body></html>
