import type { Catalog } from '../registry';

// Português brasileiro; tradução inicial com terminologia operacional revisada.
export default {
  "Dateien": "Arquivos",
  "{n} Dateien": {
    "one": "Arquivo {n}",
    "other": "Arquivos {n}"
  },
  "Gelöscht": "Excluído",
  "Herunterladen": "Baixar",
  "Löschen": "Excluir",
  "„{path}“ endgültig löschen?": "Excluir “{path}” para sempre?",
  "Noch keine Dateien. Claude legt hier Anweisungen und Wissensdateien eines Claude-Projekts oder Dateien aus einem Repo ab (MCP: ghl_import_claude_project, ghl_upload_files).": "Ainda não há arquivos. Claude armazena aqui as instruções e arquivos de conhecimento de um projeto Claude ou arquivos de um repositório (MCP: ghl_import_claude_project, ghl_upload_files)."
} satisfies Catalog;
