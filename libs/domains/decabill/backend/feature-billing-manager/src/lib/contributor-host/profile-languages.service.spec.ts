import { ProfileLanguagesService } from './profile-languages.service';

describe('ProfileLanguagesService', () => {
  const customers = { findByUserId: jest.fn() };
  const employees = { findByUserId: jest.fn() };
  const service = new ProfileLanguagesService(customers as never, employees as never);

  it('reads the choice of customers and employees', async () => {
    customers.findByUserId.mockResolvedValue({ language: 'de' });
    employees.findByUserId.mockResolvedValue({ language: 'en' });

    await expect(service.findCustomerLanguage('user-1')).resolves.toBe('de');
    await expect(service.findEmployeeLanguage('user-2')).resolves.toBe('en');
    expect(customers.findByUserId).toHaveBeenCalledWith('user-1');
    expect(employees.findByUserId).toHaveBeenCalledWith('user-2');
  });

  it.each([null, { language: null }])('has no answer for %j', async (profile) => {
    customers.findByUserId.mockResolvedValue(profile);
    employees.findByUserId.mockResolvedValue(profile);

    await expect(service.findCustomerLanguage('user-1')).resolves.toBeNull();
    await expect(service.findEmployeeLanguage('user-1')).resolves.toBeNull();
  });
});
