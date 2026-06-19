declare module 'sql.js' {
  export interface SqlJsStatic {
    Database: new (data?: ArrayLike<number> | Buffer | null) => Database;
  }
  export interface Database {
    run(sql: string, params?: unknown[]): Database;
    exec(sql: string, params?: unknown[]): QueryExecResult[];
    get(sql: string, params?: unknown[]): Record<string, unknown> | undefined;
    export(): Uint8Array;
    close(): void;
  }
  export interface QueryExecResult {
    columns: string[];
    values: unknown[][];
  }
  export default function initSqlJs(config?: Record<string, unknown>): Promise<SqlJsStatic>;
}
