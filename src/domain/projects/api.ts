import { invoke } from "@tauri-apps/api/core";
import { memoryApi } from "./memoryApi";
import type { DocumentNode, Project } from "./types";

function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export const projectsApi = {
  async listProjects(): Promise<Project[]> {
    if (!isTauri()) return memoryApi.listProjects();
    return invoke<Project[]>("list_projects");
  },
  async getProject(id: string): Promise<Project> {
    if (!isTauri()) return memoryApi.getProject(id);
    return invoke<Project>("get_project", { id });
  },
  async createProject(name: string): Promise<Project> {
    if (!isTauri()) return memoryApi.createProject(name);
    return invoke<Project>("create_project", { name });
  },
  async renameProject(id: string, name: string): Promise<Project> {
    if (!isTauri()) return memoryApi.renameProject(id, name);
    return invoke<Project>("rename_project", { id, name });
  },
  async deleteProject(id: string): Promise<void> {
    if (!isTauri()) return memoryApi.deleteProject(id);
    return invoke<void>("delete_project", { id });
  },
  async restoreProject(id: string): Promise<Project> {
    if (!isTauri()) return memoryApi.restoreProject(id);
    return invoke<Project>("restore_project", { id });
  },
  async purgeProject(id: string): Promise<void> {
    if (!isTauri()) return memoryApi.purgeProject(id);
    return invoke<void>("purge_project", { id });
  },
  async listDeletedProjects(): Promise<Project[]> {
    if (!isTauri()) return memoryApi.listDeletedProjects();
    return invoke<Project[]>("list_deleted_projects");
  },
  async listDocuments(projectId: string): Promise<DocumentNode[]> {
    if (!isTauri()) return memoryApi.listDocuments(projectId);
    return invoke<DocumentNode[]>("list_documents", { projectId });
  },
  async getDocument(id: string): Promise<DocumentNode> {
    if (!isTauri()) return memoryApi.getDocument(id);
    return invoke<DocumentNode>("get_document", { id });
  },
  async createDocument(
    projectId: string,
    title: string,
    kind: string,
    parentId?: string | null,
  ): Promise<DocumentNode> {
    if (!isTauri()) {
      return memoryApi.createDocument(projectId, title, kind, parentId);
    }
    return invoke<DocumentNode>("create_document", {
      projectId,
      title,
      kind,
      parentId: parentId ?? null,
    });
  },
  async renameDocument(id: string, title: string): Promise<DocumentNode> {
    if (!isTauri()) return memoryApi.renameDocument(id, title);
    return invoke<DocumentNode>("rename_document", { id, title });
  },
  async setDocumentExcludeFromAi(
    id: string,
    excludeFromAi: boolean,
  ): Promise<DocumentNode> {
    if (!isTauri()) {
      return memoryApi.setDocumentExcludeFromAi(id, excludeFromAi);
    }
    return invoke<DocumentNode>("set_document_exclude_from_ai", {
      id,
      excludeFromAi,
    });
  },
  async deleteDocument(id: string): Promise<void> {
    if (!isTauri()) return memoryApi.deleteDocument(id);
    return invoke<void>("delete_document", { id });
  },
  async restoreDocument(id: string): Promise<DocumentNode> {
    if (!isTauri()) return memoryApi.restoreDocument(id);
    return invoke<DocumentNode>("restore_document", { id });
  },
  async purgeDocument(id: string): Promise<void> {
    if (!isTauri()) return memoryApi.purgeDocument(id);
    return invoke<void>("purge_document", { id });
  },
  async listDeletedDocuments(projectId?: string | null): Promise<DocumentNode[]> {
    if (!isTauri()) return memoryApi.listDeletedDocuments(projectId);
    return invoke<DocumentNode[]>("list_deleted_documents", {
      projectId: projectId ?? null,
    });
  },
  async updateDocumentBody(id: string, body: string): Promise<DocumentNode> {
    if (!isTauri()) return memoryApi.updateDocumentBody(id, body);
    return invoke<DocumentNode>("update_document_body", { id, body });
  },
  async reorderDocuments(
    projectId: string,
    orderedIds: string[],
  ): Promise<DocumentNode[]> {
    if (!isTauri()) return memoryApi.reorderDocuments(projectId, orderedIds);
    return invoke<DocumentNode[]>("reorder_documents", {
      projectId,
      orderedIds,
    });
  },
  async moveDocument(
    id: string,
    newParentId: string | null | undefined,
    sortOrder: number,
  ): Promise<DocumentNode> {
    if (!isTauri()) {
      return memoryApi.moveDocument(id, newParentId, sortOrder);
    }
    return invoke<DocumentNode>("move_document", {
      id,
      newParentId: newParentId ?? null,
      sortOrder,
    });
  },
};
