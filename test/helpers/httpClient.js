const createTestClient = async (startServer, stopServer) => {
  const server = await startServer(0);
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  return {
    server,
    request: async (urlPath, options = {}) => {
      const res = await fetch(`${baseUrl}${urlPath}`, options);
      const rawText = await res.text();
      return {
        status: res.status,
        headers: Object.fromEntries(res.headers.entries()),
        text: async () => rawText,
        json: async () => JSON.parse(rawText),
      };
    },
    close: () => stopServer(server),
  };
};

module.exports = { createTestClient };
