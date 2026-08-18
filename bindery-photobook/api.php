<?php
/**
 * Bindery — OPTIONAL server-side storage for photo books.
 *
 * This endpoint is DISABLED until you set a token below. The core editor works
 * fully without it (it saves to your browser and to downloadable .book files),
 * so you can safely delete this file if you don't want server storage.
 *
 * To enable: set BINDERY_TOKEN to a long random string, then in app.js call
 * this endpoint with the same token. Keep the token secret.
 *
 * Requires PHP 8.x. Stores each book as a JSON file in ./data/.
 */

declare(strict_types=1);

const BINDERY_TOKEN = ''; // <-- set a long random secret to enable, e.g. 'k7Q...'
const MAX_BYTES     = 12 * 1024 * 1024; // 12 MB per book
const DATA_DIR      = __DIR__ . '/data';

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');

function out(int $code, array $body): never {
    http_response_code($code);
    echo json_encode($body, JSON_UNESCAPED_SLASHES);
    exit;
}

if (BINDERY_TOKEN === '') {
    out(403, ['error' => 'Server storage is disabled. Set BINDERY_TOKEN in api.php to enable it.']);
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$token  = $_SERVER['HTTP_X_BINDERY_TOKEN'] ?? ($_GET['token'] ?? '');

if (!hash_equals(BINDERY_TOKEN, (string)$token)) {
    out(401, ['error' => 'Invalid token.']);
}

/** Only allow safe ids: letters, numbers, dash, underscore. */
function safe_id(string $id): string {
    if (!preg_match('/^[A-Za-z0-9_-]{1,64}$/', $id)) {
        out(400, ['error' => 'Bad id.']);
    }
    return $id;
}

if (!is_dir(DATA_DIR)) {
    @mkdir(DATA_DIR, 0775, true);
}

$action = $_GET['action'] ?? '';

switch ($action) {
    case 'save': {
        if ($method !== 'POST') out(405, ['error' => 'Use POST.']);
        $raw = file_get_contents('php://input');
        if ($raw === false || strlen($raw) === 0) out(400, ['error' => 'Empty body.']);
        if (strlen($raw) > MAX_BYTES) out(413, ['error' => 'Book too large.']);

        $data = json_decode($raw, true);
        if (!is_array($data) || empty($data['id']) || !isset($data['project'])) {
            out(400, ['error' => 'Expected {id, project}.']);
        }
        // Validate the project is well-formed JSON we can re-encode (no code, just data).
        $project = $data['project'];
        if (!is_array($project) || empty($project['pages'])) {
            out(400, ['error' => 'Malformed project.']);
        }
        $id   = safe_id((string)$data['id']);
        $path = DATA_DIR . '/' . $id . '.book.json';
        $ok   = file_put_contents($path, json_encode($project, JSON_UNESCAPED_SLASHES), LOCK_EX);
        if ($ok === false) out(500, ['error' => 'Could not write file.']);
        out(200, ['ok' => true, 'id' => $id, 'bytes' => $ok]);
    }

    case 'load': {
        $id   = safe_id((string)($_GET['id'] ?? ''));
        $path = DATA_DIR . '/' . $id . '.book.json';
        if (!is_file($path)) out(404, ['error' => 'Not found.']);
        readfile($path);
        exit;
    }

    case 'list': {
        $out = [];
        foreach (glob(DATA_DIR . '/*.book.json') ?: [] as $f) {
            $out[] = basename($f, '.book.json');
        }
        out(200, ['books' => $out]);
    }

    default:
        out(400, ['error' => 'Unknown action. Use ?action=save|load|list.']);
}
