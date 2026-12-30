# Saimify front end

React 19 with Vite, React Router and Zustand. [ARCHITECTURE.md](ARCHITECTURE.md) explains
the folders and the rules between them. The [main README](../README.md) has the setup.

```bash
npm run dev        # http://localhost:5173, sends /api to http://localhost:3000
npm run test:all   # unit and component tests
npm run lint
npm run build
```

Keep `VITE_API_BASE_URL` empty on your computer. Then the browser sees one address for the
site and the API, and accepts the login cookies.
