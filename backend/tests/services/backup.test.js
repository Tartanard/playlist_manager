const fs = require('fs');
const os = require('os');
const path = require('path');
const Database = require('better-sqlite3');
const { backup } = require('../../scripts/backup');

let root;
beforeEach(() => { root = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-backup-')); });
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

test('copies an open database and keeps only the latest copies, leaving other files alone', async () => {
    const dbPath = path.join(root, 'app.db');
    const dir = path.join(root, 'backups');
    const db = new Database(dbPath);
    db.pragma('journal_mode = WAL');
    db.exec("CREATE TABLE t (v TEXT); INSERT INTO t VALUES ('kept')");

    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, 'notes.db'), 'mine');
    const made = [];
    for (let i = 0; i < 3; i++) {
        made.push(await backup({ dbPath, dir, keep: 2 }));
        await new Promise((resolve) => setTimeout(resolve, 5));
    }
    db.close();

    expect(fs.readdirSync(dir).sort()).toEqual(['notes.db', ...made.slice(1).map((f) => path.basename(f))]);
    const copy = new Database(made[2], { readonly: true });
    expect(copy.prepare('SELECT v FROM t').get()).toEqual({ v: 'kept' });
    copy.close();
});

test('a missing database is an error, not an empty backup', async () => {
    const dir = path.join(root, 'backups');
    await expect(backup({ dbPath: path.join(root, 'nope.db'), dir, keep: 2 })).rejects.toThrow();
    expect(fs.readdirSync(dir)).toEqual([]);
});
