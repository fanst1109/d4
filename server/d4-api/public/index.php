<?php
/* API lưu build của D4 planner (PHP 7.4 + MySQL). 1 người dùng, 1 mã bí mật (header Authorization: Bearer <mã>).
 *   GET    /d4-api/                 → [{ id, name, cls, updated, deleted }]
 *   GET    /d4-api/?id=X            → { id, name, cls, updated, data }
 *   PUT    /d4-api/?id=X            body { name, cls, updated, data } → ghi nếu không cũ hơn bản đang có (409 nếu cũ hơn)
 *   DELETE /d4-api/?id=X&updated=T  → đánh dấu đã xoá (máy khác xoá theo khi đồng bộ)
 * Cấu hình: ../config.php (không nằm trong git, xem README.md).
 */
declare(strict_types=1);
const MAX_BODY = 1048576, MAX_ROWS = 2000;

header('Access-Control-Allow-Origin: *'); // không dùng cookie, chỉ nhận mã trong header
header('Access-Control-Allow-Headers: Authorization, Content-Type');
header('Access-Control-Allow-Methods: GET, PUT, DELETE, OPTIONS');
header('Access-Control-Max-Age: 86400');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

function out(int $code, $body = null): void
{
    http_response_code($code);
    if ($body !== null) {
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    }
    exit;
}

$method = $_SERVER['REQUEST_METHOD'];
if ($method === 'OPTIONS') {
    out(204);
}

try {
    $cfg = require __DIR__ . '/../config.php';
    $given = preg_match('/^Bearer\s+(\S+)$/', $_SERVER['HTTP_AUTHORIZATION'] ?? '', $m) ? $m[1] : '';
    if ($given === '' || !hash_equals($cfg['key_sha256'], hash('sha256', $given))) {
        out(401, ['error' => 'Sai mã bí mật']);
    }

    $id = $_GET['id'] ?? null;
    if ($id !== null && (!is_string($id) || !preg_match('/^[\w-]{1,64}$/', $id))) {
        out(400, ['error' => 'id không hợp lệ']);
    }
    $db = new PDO('mysql:host=127.0.0.1;dbname=' . $cfg['db'] . ';charset=utf8mb4', $cfg['user'], $cfg['pass'], [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
        PDO::MYSQL_ATTR_FOUND_ROWS => true,
    ]);

    if ($method === 'GET' && $id === null) {
        $rows = $db->query('SELECT id, name, cls, updated, deleted FROM builds ORDER BY updated DESC')->fetchAll();
        out(200, array_map(function ($r) {
            return ['updated' => (int) $r['updated'], 'deleted' => (bool) $r['deleted']] + $r;
        }, $rows));
    }
    if ($id === null) {
        out(400, ['error' => 'thiếu id']);
    }
    if ($method === 'GET') {
        $q = $db->prepare('SELECT id, name, cls, updated, data FROM builds WHERE id = ? AND deleted = 0');
        $q->execute([$id]);
        $r = $q->fetch();
        if (!$r) {
            out(404, ['error' => 'không có build này']);
        }
        out(200, ['updated' => (int) $r['updated'], 'data' => json_decode($r['data'])] + $r);
    }

    if ($method === 'PUT') {
        $raw = file_get_contents('php://input', false, null, 0, MAX_BODY + 1);
        if (strlen($raw) > MAX_BODY) {
            out(413, ['error' => 'build quá lớn']);
        }
        $b = json_decode($raw);
        if (!is_object($b) || !is_object($b->data ?? null) || !is_string($b->name ?? null) || !is_string($b->cls ?? null)
            || !preg_match('/^\w{1,32}$/', $b->cls) || !is_int($b->updated ?? null) || $b->updated <= 0) {
            out(400, ['error' => 'dữ liệu không hợp lệ']);
        }
        $row = [$id, mb_substr($b->name, 0, 200), $b->cls, $b->updated, json_encode($b->data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRESERVE_ZERO_FRACTION), 0];
    } elseif ($method === 'DELETE') {
        $t = $_GET['updated'] ?? '';
        if (!is_string($t) || !preg_match('/^\d{1,15}$/', $t)) {
            out(400, ['error' => 'thiếu updated']);
        }
        $row = [$id, '', '', (int) $t, '', 1];
    } else {
        out(405, ['error' => 'method không hỗ trợ']);
    }

    $db->beginTransaction();
    $q = $db->prepare('SELECT updated FROM builds WHERE id = ? FOR UPDATE');
    $q->execute([$id]);
    $cur = $q->fetchColumn();
    if ($cur !== false && (int) $cur > $row[3]) {
        $db->rollBack();
        out(409, ['error' => 'server có bản mới hơn', 'updated' => (int) $cur]);
    }
    if ($cur === false && (int) $db->query('SELECT COUNT(*) FROM builds')->fetchColumn() >= MAX_ROWS) {
        $db->rollBack();
        out(507, ['error' => 'đã đầy']);
    }
    $db->prepare('REPLACE INTO builds (id, name, cls, updated, data, deleted) VALUES (?, ?, ?, ?, ?, ?)')->execute($row);
    $db->commit();
    out(200, ['id' => $id, 'updated' => $row[3]]);
} catch (Throwable $e) {
    error_log('d4-api: ' . $e->getMessage());
    out(500, ['error' => 'lỗi server']);
}
