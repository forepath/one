import { PaymentProcessor } from '@forepath/decabill/backend/util-contributor-host';
import { Injectable, Logger } from '@nestjs/common';

@Injectable()
export class PaymentProcessorFactory {
  private readonly logger = new Logger(PaymentProcessorFactory.name);
  private readonly processors = new Map<string, PaymentProcessor>();

  /** From a contributor. A package from the older `DYNAMIC_*` variable with the same type keeps replacing it. */
  contribute(processor: PaymentProcessor): void {
    if (!this.processors.has(processor.getType())) this.registerProcessor(processor);
  }

  registerProcessor(processor: PaymentProcessor): void {
    const type = processor.getType();

    if (this.processors.has(type)) {
      this.logger.warn(`Payment processor '${type}' is already registered. Overwriting.`);
    }

    this.processors.set(type, processor);
    this.logger.log(`Registered payment processor: ${type}`);
  }

  getProcessor(type: string): PaymentProcessor {
    const processor = this.processors.get(type);

    if (!processor) {
      const available = Array.from(this.processors.keys()).join(', ');

      throw new Error(`Payment processor '${type}' not found. Available: ${available || 'none'}`);
    }

    return processor;
  }

  getRegisteredTypes(): string[] {
    return Array.from(this.processors.keys());
  }
}
