/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Address of the visitor map site without trailing slash, e.g. https://zoobros-dev.web.app. */
  readonly VITE_PUBLIC_MAP_URL?: string
}
