<?php
/* API danh sách build chung của D4 planner (PHP 7.4 + MySQL). Không cần đăng nhập: ai cũng xem, ghi, xoá được.
 *   GET    /d4-api/        → [{ id, name, cls, season, updated }]
 *   GET    /d4-api/?id=X   → { id, name, cls, season, updated, data }
 *   PUT    /d4-api/?id=X   body { name, cls, season, base, data } → { id, updated }; base = updated của bản đang sửa (0 = build mới),
 *                          409 nếu server đang có bản khác base; season thiếu / null = giữ season đang có
 *   DELETE /d4-api/?id=X   → ẩn khỏi danh sách (dữ liệu còn trong DB, khôi phục: UPDATE builds SET deleted = 0 WHERE id = …)
 * Cấu hình: ../config.php (không nằm trong git, xem README.md). Giới hạn số lần gọi: nginx.
 */
declare(strict_types=1);
const MAX_BODY = 524288, MAX_ROWS = 2000;

header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Headers: Content-Type');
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

function season(array $r): ?int
{
    return $r['season'] === null ? null : (int) $r['season'];
}

$method = $_SERVER['REQUEST_METHOD'];
if ($method === 'OPTIONS') {
    out(204);
}

try {
    $cfg = require __DIR__ . '/../config.php';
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
        $rows = $db->query('SELECT id, name, cls, season, updated FROM builds WHERE deleted = 0 ORDER BY updated DESC')->fetchAll();
        out(200, array_map(function ($r) {
            return ['updated' => (int) $r['updated'], 'season' => season($r)] + $r;
        }, $rows));
    }
    if ($id === null) {
        out(400, ['error' => 'thiếu id']);
    }
    if ($method === 'GET') {
        $q = $db->prepare('SELECT id, name, cls, season, updated, data FROM builds WHERE id = ? AND deleted = 0');
        $q->execute([$id]);
        $r = $q->fetch();
        if (!$r) {
            out(404, ['error' => 'không có build này']);
        }
        out(200, ['updated' => (int) $r['updated'], 'season' => season($r), 'data' => json_decode($r['data'])] + $r);
    }

    if ($method === 'PUT') {
        $raw = file_get_contents('php://input', false, null, 0, MAX_BODY + 1);
        if (strlen($raw) > MAX_BODY) {
            out(413, ['error' => 'build quá lớn']);
        }
        $b = json_decode($raw);
        if (!is_object($b) || !is_object($b->data ?? null) || !is_string($b->name ?? null) || !is_string($b->cls ?? null)
            || !preg_match('/^\w{1,32}$/', $b->cls) || !is_int($b->base ?? null)
            || (isset($b->season) && (!is_int($b->season) || $b->season < 1 || $b->season > 999))) {
            out(400, ['error' => 'dữ liệu không hợp lệ']);
        }
        $data = json_encode($b->data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRESERVE_ZERO_FRACTION);
    } elseif ($method !== 'DELETE') {
        out(405, ['error' => 'method không hỗ trợ']);
    }

    $db->beginTransaction();
    $q = $db->prepare('SELECT updated, deleted, season FROM builds WHERE id = ? FOR UPDATE');
    $q->execute([$id]);
    $cur = $q->fetch();
    $now = max((int) round(microtime(true) * 1000), $cur ? (int) $cur['updated'] + 1 : 0);
    if ($method === 'DELETE') {
        $db->prepare('UPDATE builds SET deleted = 1, updated = ? WHERE id = ? AND deleted = 0')->execute([$now, $id]);
        $db->commit();
        out(200, ['id' => $id]);
    }
    if ($cur && !$cur['deleted'] && (int) $cur['updated'] !== $b->base) {
        $db->rollBack();
        out(409, ['error' => 'server có bản khác', 'updated' => (int) $cur['updated']]);
    }
    if (!$cur && (int) $db->query('SELECT COUNT(*) FROM builds')->fetchColumn() >= MAX_ROWS
        && !$db->exec('DELETE FROM builds WHERE deleted = 1 ORDER BY updated LIMIT 50')) { // đầy: bỏ bớt build đã xoá lâu nhất
        $db->rollBack();
        out(507, ['error' => 'danh sách đã đầy']);
    }
    $db->prepare('REPLACE INTO builds (id, name, cls, season, updated, data, deleted) VALUES (?, ?, ?, ?, ?, ?, 0)')
        ->execute([$id, mb_substr($b->name, 0, 200), $b->cls, $b->season ?? ($cur ? season($cur) : null), $now, $data]);
    $db->commit();
    out(200, ['id' => $id, 'updated' => $now]);
} catch (Throwable $e) {
    error_log('d4-api: ' . $e->getMessage());
    out(500, ['error' => 'lỗi server']);
}
