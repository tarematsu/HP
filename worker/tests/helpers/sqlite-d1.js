// Shared D1-shaped adapter over a node:sqlite DatabaseSync for tests.
//
// Default statement semantics (the common local variant): bind() returns a
// new statement exposing sql/bindings, first() resolves the row or null,
// all() resolves { results }, and run() resolves
// { meta: { changes: Number(changes || 0) } }. SQL is prepared lazily at
// execution time. The adapter deliberately has no batch/exec unless opted
// in, because production code feature-detects db.batch.
//
// Options preserve the axes on which the former local adapters differed:
//   onPrepare(sql)             called from prepare(), before any eager prepare
//   onBind(sql, params)        called from bind()
//   onExecute(kind, sql, params)  called before first/all/run executes
//   onResult(kind, sql, params, result)  called with the resolved value
//   rewriteSql(sql)            SQL handed to sqlite (statement.sql stays original)
//   eagerPrepare               sqlite.prepare() inside prepare() instead of at execution
//   mutateBind                 bind() mutates and returns the same statement
//   plainRows                  copy rows to plain objects (node:sqlite rows are null-prototype)
//   success                    run() result gains success: true
//   rawRun                     run() resolves the raw sqlite { changes, lastInsertRowid }
//   batch                      'transaction' (sequential run() in BEGIN/COMMIT,
//                              rollback on error), 'parallel' (Promise.all of
//                              run()), or 'changes' (transactional, resolves
//                              the meta.changes array)
export function sqliteD1(sqlite, options = {}) {
  const {
    onPrepare, onBind, onExecute, onResult, rewriteSql,
    eagerPrepare = false, mutateBind = false, plainRows = false,
    success = false, rawRun = false, batch = null,
  } = options;

  function statement(sql, bindings, prepared) {
    const execSql = rewriteSql ? rewriteSql(sql) : sql;
    const prepare = () => prepared ?? sqlite.prepare(execSql);
    const row = (value) => (plainRows && value ? { ...value } : value);
    const stmt = {
      sql,
      bindings,
      bind(...params) {
        onBind?.(sql, params);
        if (mutateBind) {
          stmt.bindings = params;
          bindings = params;
          return stmt;
        }
        return statement(sql, params, prepared);
      },
      async first() {
        onExecute?.('first', sql, bindings);
        const result = row(prepare().get(...bindings)) ?? null;
        onResult?.('first', sql, bindings, result);
        return result;
      },
      async all() {
        onExecute?.('all', sql, bindings);
        const rows = prepare().all(...bindings);
        const result = { results: plainRows ? rows.map((value) => ({ ...value })) : rows };
        onResult?.('all', sql, bindings, result);
        return result;
      },
      async run() {
        onExecute?.('run', sql, bindings);
        const raw = prepare().run(...bindings);
        const result = rawRun
          ? raw
          : { ...(success ? { success: true } : {}), meta: { changes: Number(raw.changes || 0) } };
        onResult?.('run', sql, bindings, result);
        return result;
      },
    };
    return stmt;
  }

  const adapter = {
    prepare(sql) {
      onPrepare?.(sql);
      const prepared = eagerPrepare
        ? sqlite.prepare(rewriteSql ? rewriteSql(sql) : sql)
        : null;
      return statement(sql, [], prepared);
    },
  };

  if (batch === 'parallel') {
    adapter.batch = async (statements) => Promise.all(statements.map((item) => item.run()));
  } else if (batch === 'transaction' || batch === 'changes') {
    adapter.batch = async (statements) => {
      sqlite.exec('BEGIN');
      try {
        const results = [];
        for (const item of statements) results.push(await item.run());
        sqlite.exec('COMMIT');
        return batch === 'changes' ? results.map((result) => result.meta.changes) : results;
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    };
  } else if (batch !== null) {
    throw new Error(`unknown sqliteD1 batch mode: ${batch}`);
  }

  return adapter;
}
