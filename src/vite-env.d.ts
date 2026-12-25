/// <reference types="vite/client" />

interface Navigator {
  readonly deviceMemory?: number;
}

interface Performance {
  readonly memory?: {
    jsHeapSizeLimit: number;
    totalJSHeapSize: number;
    usedJSHeapSize: number;
  };
}
