const mockPost = jest.fn();

jest.mock('axios', () => ({ post: mockPost }));

const RESET_URL = 'https://reset.example/token';
const VERIFY_URL = 'https://verify.example/token';

const loadEmailService = (envOverrides = {}) => {
   jest.resetModules();
   jest.doMock('../src/config/env', () => ({
      NODE_ENV: 'production',
      BREVO_API_KEY: 'test_key',
      EMAIL_FROM: 'noreply@example.com',
      ...envOverrides
   }));

   return require('../src/services/email.service');
};

describe('email.service', () => {
   let consoleSpy;

   beforeEach(() => {
      jest.clearAllMocks();
      mockPost.mockResolvedValue({ data: { messageId: 'msg_1' } });
      consoleSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
   });

   afterEach(() => consoleSpy.mockRestore());

   it.each([
      ['sendPasswordResetEmail', RESET_URL, 'Reset your Saimify password'],
      ['sendVerificationEmail', VERIFY_URL, 'Verify your Saimify email']
   ])('%s sends the link through the HTTPS API', async (method, url, subject) => {
      await loadEmailService()[method]('user@example.com', url);

      expect(mockPost).toHaveBeenCalledTimes(1);
      const [address, body, options] = mockPost.mock.calls[0];
      expect(address).toBe('https://api.brevo.com/v3/smtp/email');
      expect(body).toMatchObject({
         sender: { name: 'Saimify', email: 'noreply@example.com' },
         to: [{ email: 'user@example.com' }],
         subject
      });
      expect(body.htmlContent).toContain(url);
      // Brevo would replace the address in an <a href> with its own.
      expect(body.htmlContent).not.toContain('href');
      expect(options.headers['api-key']).toBe('test_key');
      expect(consoleSpy).not.toHaveBeenCalled();
   });

   it.each([
      ['sendPasswordResetEmail', RESET_URL],
      ['sendVerificationEmail', VERIFY_URL]
   ])('%s prints the link in development without a key', async (method, url) => {
      const service = loadEmailService({ NODE_ENV: 'development', BREVO_API_KEY: undefined });

      await service[method]('user@example.com', url);

      expect(mockPost).not.toHaveBeenCalled();
      expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining(url));
   });

   it('never prints the link in production, it fails instead', async () => {
      const service = loadEmailService({ BREVO_API_KEY: undefined });

      await expect(service.sendVerificationEmail('user@example.com', VERIFY_URL))
         .rejects.toThrow('BREVO_API_KEY is not set');
      expect(consoleSpy).not.toHaveBeenCalled();
   });

   it('reports the reason of the service without the API key', async () => {
      const axiosError = Object.assign(new Error('Request failed'), {
         config: { headers: { 'api-key': 'test_key' } },
         response: { data: { message: 'Sender is not valid' } }
      });
      mockPost.mockRejectedValue(axiosError);

      const error = await loadEmailService()
         .sendVerificationEmail('user@example.com', VERIFY_URL)
         .catch((err) => err);

      expect(error.message).toContain('Sender is not valid');
      expect(error.config).toBeUndefined();
      expect(error.cause).toBeUndefined();
   });
});
