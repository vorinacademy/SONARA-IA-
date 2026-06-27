export function getApiUrl(path: string): string {
  const isProd = import.meta.env.PROD;
  const envUrl = import.meta.env.VITE_API_URL || (import.meta.env as any).NEXT_PUBLIC_API_URL;
  
  if (isProd) {
    if (!envUrl) {
      // Em produção, se VITE_API_URL estiver ausente, retorna um caminho local inválido
      // para evitar redirecionamento silencioso para localhost:3001.
      return `/CONFIG_ERROR_MISSING_VITE_API_URL${path}`;
    }
    return `${envUrl.replace(/\/$/, '')}${path}`;
  }
  
  // Ambiente de desenvolvimento local: usar a variável de ambiente se presente, ou localhost:3001 como padrão.
  const baseUrl = envUrl || "http://localhost:3001";
  return `${baseUrl.replace(/\/$/, '')}${path}`;
}
