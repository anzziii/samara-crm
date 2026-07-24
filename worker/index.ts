import handler from "vinext/server/app-router-entry";

type WorkerEnv = Record<string, unknown>;

interface WorkerExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
}

const worker = {
  fetch(request: Request, env: WorkerEnv, context: WorkerExecutionContext): Promise<Response> {
    return handler.fetch(request, env, context);
  },
};

export default worker;
