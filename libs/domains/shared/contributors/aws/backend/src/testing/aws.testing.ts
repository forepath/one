import { EC2Client } from '@aws-sdk/client-ec2';

/** Every command has its own input, so the test names the type it needs. */
export type AwsHandlers<TInput> = Record<string, (input: TInput) => unknown>;
export type AwsCommand<TInput> = { constructor: { name: string }; input: TInput };

export const AWS_TEST_CREDENTIALS = { accessKeyId: 'AKIAEXAMPLE', secretAccessKey: 'aws-secret-value' };

/** `DescribeImagesCommand` is called `describeImages` here. */
function nameOf(command: AwsCommand<unknown>): string {
  const name = command.constructor.name.replace(/Command$/, '');

  return name.charAt(0).toLowerCase() + name.slice(1);
}

/** Answers the commands of every region and records their names with their input. */
export function fakeEc2<TInput>(handlers: AwsHandlers<TInput>): Array<{ name: string; input: TInput }> {
  const calls: Array<{ name: string; input: TInput }> = [];

  jest.spyOn(EC2Client.prototype, 'send').mockImplementation((async (command: AwsCommand<TInput>) => {
    const name = nameOf(command);

    calls.push({ name, input: command.input });

    return (await handlers[name]?.(command.input)) ?? {};
  }) as never);

  return calls;
}

export function awsError(name: string, status = 400, message = name): Error {
  return Object.assign(new Error(message), { name, $metadata: { httpStatusCode: status } });
}

export function awsPriceItem(attributes: object, unit: string, price: string): string {
  return JSON.stringify({
    product: { attributes },
    terms: { OnDemand: { a: { priceDimensions: { b: { unit, pricePerUnit: { USD: price } } } } } },
  });
}
