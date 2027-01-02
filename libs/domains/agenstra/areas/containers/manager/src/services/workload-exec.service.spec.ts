import { type ContainerServices, createContainerServices } from '../testing/container-services.testing';
import {
  containerDouble,
  createMicrovmDoubles,
  execDouble,
  MICROVM_LABELS,
  type MicrovmDoubles,
} from '../testing/microvm-doubles.testing';

describe('WorkloadExecService', () => {
  let service: ContainerServices;
  let containers: MicrovmDoubles['containers'];

  beforeEach(async () => {
    const doubles = createMicrovmDoubles();

    ({ containers } = doubles);
    service = await createContainerServices(doubles.docker);
    jest.spyOn(service, 'ensureImageExists').mockResolvedValue(undefined);
  });

  describe('exec', () => {
    it('runs commands inside the guest through vm-exec as the unprivileged VMM user', async () => {
      containers.set('vm-1', containerDouble('vm-1', MICROVM_LABELS));
      containers.get('vm-1')!.exec.mockImplementation(async () => execDouble('/home/agenstra'));

      await service.getContainerHomeDirectory('vm-1').catch(() => undefined);
      await service.getContainerHomeDirectory('vm-1').catch(() => undefined);

      const options = containers.get('vm-1')!.exec.mock.calls[0][0];

      expect(options.User).toBe('agenstra-vmm');
      expect(options.Cmd.slice(0, 4)).toEqual(['/usr/lib/agenstra-microvm/vm-exec', '--user', 'agenstra', '--']);
      expect(options.Cmd.slice(4)).toEqual(['sh', '-c', 'printf %s "${HOME:-/home/agenstra}"']);
    });

    it('detects microVM workers once per container', async () => {
      containers.set('vm-2', containerDouble('vm-2', MICROVM_LABELS));

      await expect((service as any).isMicrovmContainer('vm-2')).resolves.toBe(true);
      await expect((service as any).isMicrovmContainer('vm-2')).resolves.toBe(true);
      expect(containers.get('vm-2')!.inspect).toHaveBeenCalledTimes(1);
    });

    it('never runs an exec in the launcher when the microVM detection fails', async () => {
      const vm = containerDouble('vm-flaky', MICROVM_LABELS);

      vm.inspect.mockRejectedValue(Object.assign(new Error('daemon busy'), { statusCode: 500 }));
      containers.set('vm-flaky', vm);

      await service.getContainerHomeDirectory('vm-flaky').catch(() => undefined);

      expect(vm.exec).not.toHaveBeenCalled();
    });

    it('keeps execs of other containers unchanged', async () => {
      containers.set('runc-1', containerDouble('runc-1'));

      await service.getContainerHomeDirectory('runc-1').catch(() => undefined);

      const options = containers.get('runc-1')!.exec.mock.calls[0][0];

      expect(options.User).toBe('agenstra');
      expect(options.Cmd[0]).toBe('sh');
    });
  });
});
