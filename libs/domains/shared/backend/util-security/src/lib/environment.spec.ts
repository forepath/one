import { isDevelopmentLikeEnvironment, isProductionLikeEnvironment } from './environment';

describe('environment', () => {
  it('treats explicit development and test as development-like', () => {
    expect(isDevelopmentLikeEnvironment({ NODE_ENV: 'development' })).toBe(true);
    expect(isDevelopmentLikeEnvironment({ NODE_ENV: 'test' })).toBe(true);
    expect(isDevelopmentLikeEnvironment({ NODE_ENV: ' Development ' })).toBe(true);
  });

  it('treats production, unset and unknown values as production-like', () => {
    expect(isProductionLikeEnvironment({ NODE_ENV: 'production' })).toBe(true);
    expect(isProductionLikeEnvironment({})).toBe(true);
    expect(isProductionLikeEnvironment({ NODE_ENV: '' })).toBe(true);
    expect(isProductionLikeEnvironment({ NODE_ENV: 'staging' })).toBe(true);
    expect(isProductionLikeEnvironment({ NODE_ENV: 'dev' })).toBe(true);
  });

  it('treats jest workers without NODE_ENV as development-like, but not when NODE_ENV is production', () => {
    expect(isDevelopmentLikeEnvironment({ JEST_WORKER_ID: '1' })).toBe(true);
    expect(isDevelopmentLikeEnvironment({ JEST_WORKER_ID: '1', NODE_ENV: 'production' })).toBe(false);
    expect(isDevelopmentLikeEnvironment({ JEST_WORKER_ID: '1', NODE_ENV: 'staging' })).toBe(false);
  });

  it('reads process.env by default', () => {
    expect(isDevelopmentLikeEnvironment()).toBe(!isProductionLikeEnvironment());
  });
});
