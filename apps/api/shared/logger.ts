/**
 * Minimal structured logger shared by the API process and the workspace
 * scripts. Keeps one line per event so development output stays readable and
 * production logs stay machine-parseable.
 */
type Level = 'info' | 'warn' | 'error';

function write(level: Level, message: string, detail?: unknown): void {
  const line = {
    ts: new Date().toISOString(),
    level,
    service: 'nabdew-api',
    message,
    ...(detail === undefined ? {} : { detail })
  };
  const output = JSON.stringify(line);
  if (level === 'error') console.error(output);
  else if (level === 'warn') console.warn(output);
  else console.log(output);
}

const logger = {
  info: (message: string, detail?: unknown) => write('info', message, detail),
  warn: (message: string, detail?: unknown) => write('warn', message, detail),
  error: (message: string, detail?: unknown) => write('error', message, detail)
};

export default logger;
