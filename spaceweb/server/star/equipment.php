<?php
declare(strict_types=1);

function inventory(bool $admin=false, ?string $id=null): array {
    global $site;
    $items=[];
    foreach ($site['products'] as $p) {
        if($id===null || $p['id']===$id) $items[$p['id']]=$p+['visible'=>true,'revision'=>0];
    }
    $sql='SELECT id,data,visible,revision,photo IS NOT NULL AS has_photo FROM star_equipment';
    $rows=$id===null ? run($sql.' ORDER BY created,id') : run($sql.' WHERE id=?',[$id]);
    foreach($rows as $row) {
        $key=$row['id'];
        if($row['data']===null || (!$admin && !$row['visible'])) {
            unset($items[$key]);
            continue;
        }
        $p=json_decode($row['data'],true,32,JSON_THROW_ON_ERROR);
        $p['id']=$key;
        $p['revision']=(int)$row['revision'];
        $p['visible']=(bool)$row['visible'];
        if($row['has_photo']) $p['image']='/api/equipment-photo/'.$key.'?v='.$p['revision'];
        $items[$key]=$p;
    }
    return array_values($items);
}
function cleanModel(array $p): array {
    global $site;
    $model=[];
    foreach(['name'=>180,'brand'=>90,'category'=>20,'description'=>3000,'note'=>1500,'source'=>1400] as $k=>$max)
        $model[$k]=field($p,$k,$max,in_array($k,['note','source'],true)?0:1);
    check(in_array($model['category'],array_column($site['categories'],'id'),true));
    $link=$model['source'];
    check(!$link || (filter_var($link,FILTER_VALIDATE_URL) && strtolower(parse_url($link,PHP_URL_SCHEME)??'')==='https'),
        'Нужна полная ссылка, начинающаяся с https://');
    $price=$p['priceUsd']??null;
    check($price===null || ((is_int($price)||is_float($price)) && $price>=0 && $price<=999999999),
        'Проверьте цену в долларах.');
    $model['priceUsd']=$price;
    $model['specs']=[];
    $seen=[];
    check(is_array($p['specs']??null) && count($p['specs'])<=40);
    foreach($p['specs'] as $pair){
        check(is_array($pair));
        $label=field($pair,'label',90,1);
        $key=mb_strtolower($label,'UTF-8');
        check(!isset($seen[$key]),'Названия характеристик должны отличаться.');
        $seen[$key]=true;
        $model['specs'][]=['label'=>$label,'value'=>field($pair,'value',350,1)];
    }
    return $model;
}
function manageEquipment(): never {
    global $site;
    $role=requireRole(false);
    method('GET','POST');
    if($_SERVER['REQUEST_METHOD']==='GET') respond(['role'=>$role,'items'=>inventory(true)]);
    $change=parseObject(field($_POST,'change',150000,1));
    $action=$change['action']??'';
    check(in_array($action,['create','update','delete'],true));
    $new=$action==='create';
    $delete=$action==='delete';
    $revision=$change['revision']??null;
    check(is_int($revision) && $revision>=0 && is_bool($change['visible']??null));
    $id=$new ? bin2hex(random_bytes(16)) : field($change,'id',90,1);
    check((bool)preg_match('/^[a-z0-9-]+$/D',$id));
    if($new) check(!$revision && !isset($change['id']));
    elseif(!$revision) check(in_array($id,array_column($site['products'],'id'),true),'Модель не найдена.');
    if(!$delete) check(is_array($change['product']??null));
    $data=$delete ? null : json_encode(cleanModel($change['product']),JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR);
    $visible=(int)(!$delete && $change['visible']);
    $photo=null;
    if(!$delete && isset($_FILES['photo'])){
        $f=$_FILES['photo'];
        check($f['error']===UPLOAD_ERR_OK && $f['size']<=900000 && is_uploaded_file($f['tmp_name']),'Проверьте размер фото.');
        $info=@getimagesize($f['tmp_name']);
        check(($info[2]??0)===IMAGETYPE_JPEG && max($info[0],$info[1])<=1600,'Не удалось обработать фото.');
        $photo=file_get_contents($f['tmp_name']);
    }
    $replace=$delete || $photo!==null || ($change['removePhoto']??false)===true;
    $conflict='Карточку уже изменили. Обновите список и откройте её заново.';
    if(!$revision) {
        try {
            run('INSERT INTO star_equipment(id,data,visible,revision,photo,created) VALUES(?,?,?,1,?,?)',
                [$id,$data,$visible,$photo,nowMs()]);
        } catch(PDOException $e) {
            if(($e->errorInfo[1]??0)===1062) fail($conflict,409);
            throw $e;
        }
    } else {
        $q=run('UPDATE star_equipment SET data=?,visible=?,revision=revision+1,photo=IF(?, ?, photo)
            WHERE id=? AND revision=? AND data IS NOT NULL',[$data,$visible,(int)$replace,$photo,$id,$revision]);
        if(!$q->rowCount()) fail($conflict,409);
    }
    respond(['id'=>$id]);
}
function photo(string $id): never {
    $data=run('SELECT photo FROM star_equipment WHERE id=? AND data IS NOT NULL AND (visible=1 OR ?=1)',
        [$id,(int)(role()!==null)])->fetchColumn();
    if(!$data) fail('Фото не найдено.',404);
    header('Content-Type: image/jpeg');
    header("Content-Security-Policy: default-src 'none'; sandbox");
    echo $data;
    exit;
}
