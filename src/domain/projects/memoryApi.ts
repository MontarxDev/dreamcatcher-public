import type { DocumentNode, Project } from "./types";

const STORAGE_KEY = "dreamcatcher.memory.db.v1";

type MemoryDb = {
  projects: Project[];
  documents: DocumentNode[];
};

function now() {
  return new Date().toISOString();
}

function uid() {
  return crypto.randomUUID();
}

function load(): MemoryDb {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) {
    return { projects: [], documents: [] };
  }
  return JSON.parse(raw) as MemoryDb;
}

function save(db: MemoryDb) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
}

function countWords(text: string) {
  return text
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .split(/\s+/)
    .filter(Boolean).length;
}

function refreshProjectWordCount(db: MemoryDb, projectId: string) {
  const project = db.projects.find((p) => p.id === projectId);
  if (!project) return;
  project.wordCount = db.documents
    .filter(
      (d) =>
        d.projectId === projectId && d.kind === "document" && !d.deletedAt,
    )
    .reduce((sum, d) => sum + countWords(d.body), 0);
  project.updatedAt = now();
}

export const memoryApi = {
  async listProjects(): Promise<Project[]> {
    return [...load().projects]
      .filter((p) => !p.deletedAt)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  },
  async listDeletedProjects(): Promise<Project[]> {
    return [...load().projects]
      .filter((p) => !!p.deletedAt)
      .sort((a, b) => (b.deletedAt ?? "").localeCompare(a.deletedAt ?? ""));
  },
  async getProject(id: string): Promise<Project> {
    const project = load().projects.find((p) => p.id === id);
    if (!project) throw new Error(`not found: project ${id}`);
    return project;
  },
  async createProject(name: string): Promise<Project> {
    const db = load();
    const ts = now();
    const project: Project = {
      id: uid(),
      name,
      createdAt: ts,
      updatedAt: ts,
      wordCount: 0,
      thumbnailPath: null,
    };
    const doc: DocumentNode = {
      id: uid(),
      projectId: project.id,
      parentId: null,
      title: "Untitled",
      kind: "document",
      body: "",
      sortOrder: 0,
      createdAt: ts,
      updatedAt: ts,
      excludeFromAi: false,
    };
    db.projects.unshift(project);
    db.documents.push(doc);
    save(db);
    return project;
  },
  async renameProject(id: string, name: string): Promise<Project> {
    const db = load();
    const project = db.projects.find((p) => p.id === id);
    if (!project) throw new Error(`not found: project ${id}`);
    project.name = name;
    project.updatedAt = now();
    save(db);
    return project;
  },
  async deleteProject(id: string): Promise<void> {
    const db = load();
    const project = db.projects.find((p) => p.id === id);
    if (!project || project.deletedAt) {
      throw new Error(`not found: project ${id}`);
    }
    const ts = now();
    project.deletedAt = ts;
    project.updatedAt = ts;
    save(db);
  },
  async restoreProject(id: string): Promise<Project> {
    const db = load();
    const project = db.projects.find((p) => p.id === id);
    if (!project?.deletedAt) throw new Error(`not found: deleted project ${id}`);
    project.deletedAt = null;
    project.updatedAt = now();
    save(db);
    return project;
  },
  async purgeProject(id: string): Promise<void> {
    const db = load();
    // Never-delete rule: only a project already in the Recycling Bin can be removed for good.
    if (!db.projects.find((p) => p.id === id)?.deletedAt) throw new Error(`not found: deleted project ${id}`);
    db.projects = db.projects.filter((p) => p.id !== id);
    db.documents = db.documents.filter((d) => d.projectId !== id);
    save(db);
  },
  async listDocuments(projectId: string): Promise<DocumentNode[]> {
    return load()
      .documents.filter((d) => d.projectId === projectId && !d.deletedAt)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt));
  },
  async listDeletedDocuments(projectId?: string | null): Promise<DocumentNode[]> {
    return load()
      .documents.filter(
        (d) =>
          !!d.deletedAt &&
          (projectId == null || projectId === "" || d.projectId === projectId),
      )
      .sort((a, b) => (b.deletedAt ?? "").localeCompare(a.deletedAt ?? ""));
  },
  async getDocument(id: string): Promise<DocumentNode> {
    const doc = load().documents.find((d) => d.id === id);
    if (!doc) throw new Error(`not found: document ${id}`);
    return doc;
  },
  async createDocument(
    projectId: string,
    title: string,
    kind: string,
    parentId?: string | null,
  ): Promise<DocumentNode> {
    const db = load();
    if (!db.projects.some((p) => p.id === projectId)) {
      throw new Error(`not found: project ${projectId}`);
    }
    const siblings = db.documents.filter(
      (d) =>
        d.projectId === projectId &&
        (d.parentId ?? null) === (parentId ?? null),
    );
    const ts = now();
    const doc: DocumentNode = {
      id: uid(),
      projectId,
      parentId: parentId ?? null,
      title,
      kind,
      body: "",
      sortOrder: siblings.length,
      createdAt: ts,
      updatedAt: ts,
      excludeFromAi: false,
    };
    db.documents.push(doc);
    refreshProjectWordCount(db, projectId);
    save(db);
    return doc;
  },
  async setDocumentExcludeFromAi(
    id: string,
    excludeFromAi: boolean,
  ): Promise<DocumentNode> {
    const db = load();
    const doc = db.documents.find((d) => d.id === id);
    if (!doc) throw new Error(`not found: document ${id}`);
    doc.excludeFromAi = excludeFromAi;
    doc.updatedAt = now();
    save(db);
    return doc;
  },
  async renameDocument(id: string, title: string): Promise<DocumentNode> {
    const db = load();
    const doc = db.documents.find((d) => d.id === id);
    if (!doc) throw new Error(`not found: document ${id}`);
    doc.title = title;
    doc.updatedAt = now();
    refreshProjectWordCount(db, doc.projectId);
    save(db);
    return doc;
  },
  async deleteDocument(id: string): Promise<void> {
    const db = load();
    const doc = db.documents.find((d) => d.id === id && !d.deletedAt);
    if (!doc) throw new Error(`not found: document ${id}`);
    const remove = new Set<string>([id]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const d of db.documents) {
        if (
          !d.deletedAt &&
          d.parentId &&
          remove.has(d.parentId) &&
          !remove.has(d.id)
        ) {
          remove.add(d.id);
          changed = true;
        }
      }
    }
    const ts = now();
    for (const d of db.documents) {
      if (remove.has(d.id)) {
        d.deletedAt = ts;
        d.updatedAt = ts;
      }
    }
    refreshProjectWordCount(db, doc.projectId);
    save(db);
  },
  async restoreDocument(id: string): Promise<DocumentNode> {
    const db = load();
    const doc = db.documents.find((d) => d.id === id);
    if (!doc?.deletedAt) throw new Error(`not found: deleted document ${id}`);
    doc.deletedAt = null;
    doc.updatedAt = now();
    refreshProjectWordCount(db, doc.projectId);
    save(db);
    return doc;
  },
  async purgeDocument(id: string): Promise<void> {
    const db = load();
    const doc = db.documents.find((d) => d.id === id);
    if (!doc?.deletedAt) throw new Error(`not found: deleted document ${id}`);
    db.documents = db.documents.filter((d) => d.id !== id);
    refreshProjectWordCount(db, doc.projectId);
    save(db);
  },
  async updateDocumentBody(id: string, body: string): Promise<DocumentNode> {
    const db = load();
    const doc = db.documents.find((d) => d.id === id);
    if (!doc) throw new Error(`not found: document ${id}`);
    doc.body = body;
    doc.updatedAt = now();
    refreshProjectWordCount(db, doc.projectId);
    save(db);
    return doc;
  },
  async reorderDocuments(
    projectId: string,
    orderedIds: string[],
  ): Promise<DocumentNode[]> {
    const db = load();
    orderedIds.forEach((id, index) => {
      const doc = db.documents.find((d) => d.id === id && d.projectId === projectId);
      if (!doc) throw new Error(`not found: document ${id}`);
      doc.sortOrder = index;
      doc.updatedAt = now();
    });
    refreshProjectWordCount(db, projectId);
    save(db);
    return memoryApi.listDocuments(projectId);
  },
  async moveDocument(
    id: string,
    newParentId: string | null | undefined,
    sortOrder: number,
  ): Promise<DocumentNode> {
    const db = load();
    const doc = db.documents.find((d) => d.id === id);
    if (!doc) throw new Error(`not found: document ${id}`);
    doc.parentId = newParentId ?? null;
    doc.sortOrder = sortOrder;
    doc.updatedAt = now();
    refreshProjectWordCount(db, doc.projectId);
    save(db);
    return doc;
  },
};
