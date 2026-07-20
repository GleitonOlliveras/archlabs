import { logger } from "./logger.js";

type Task<T> = () => Promise<T>;

interface QueueItem<T> {
  task: Task<T>;
  resolve: (value: T) => void;
  reject: (reason: unknown) => void;
  label: string;
}

/**
 * Fila assíncrona para processar tarefas sequencialmente.
 * Evita sobrecarga de API e garante ordem de processamento.
 */
export class AsyncQueue {
  private queue: QueueItem<any>[] = [];
  private running = false;
  private tag: string;

  constructor(tag = "QUEUE") {
    this.tag = tag;
  }

  /**
   * Adiciona uma tarefa à fila e retorna uma Promise que resolve
   * quando a tarefa for executada.
   */
  enqueue<T>(label: string, task: Task<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.queue.push({ task, resolve, reject, label });
      logger.debug(this.tag, `Enfileirado: ${label} (${this.queue.length} na fila)`);

      if (!this.running) {
        this.processNext();
      }
    });
  }

  private async processNext(): Promise<void> {
    if (this.queue.length === 0) {
      this.running = false;
      return;
    }

    this.running = true;
    const item = this.queue.shift()!;

    logger.info(this.tag, `▶ Processando: ${item.label}`);

    try {
      const result = await item.task();
      item.resolve(result);
    } catch (error) {
      logger.error(this.tag, `✗ Falha: ${item.label} — ${(error as Error).message}`);
      item.reject(error);
    }

    // Pequeno delay entre tarefas (rate limiting)
    await new Promise((r) => setTimeout(r, 1000));

    this.processNext();
  }

  /** Número de tarefas pendentes na fila */
  get pending(): number {
    return this.queue.length;
  }
}
