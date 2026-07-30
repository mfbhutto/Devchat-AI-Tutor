import { v4 as uuidv4 } from "uuid";

/**
 * ─── Branching data structure ───────────────────────────────────────────────
 *
 * Conversations use a **tree** (not a flat array). Each message is a node;
 * sibling nodes = alternate branches (e.g. edited user messages).
 *
 * conversation.messageTree = {
 *   nodes: {
 *     [messageId]: {
 *       id, role, content,
 *       parentId: string | null,   // null = top-level (first turn)
 *       children: string[],        // ordered child message ids
 *       activeChildIndex: number,  // which child branch is active below this node
 *       attachment?, artifacts?, streaming?, searching?,
 *     }
 *   },
 *   rootIds: string[],             // ids of first messages (siblings when edited)
 *   activeRootIndex: number,        // which root branch is active
 *   headId: string | null,          // leaf of the currently active path
 * }
 *
 * The **active path** (what the UI shows) is resolved by:
 *   rootIds[activeRootIndex] → follow children[activeChildIndex] until no children.
 *
 * Editing message M creates a **new sibling** under M's parent with the new text;
 * descendants of the old branch remain in `nodes` but are off the active path.
 * ─────────────────────────────────────────────────────────────────────────────
 */

export function createEmptyTree() {
  return {
    nodes: {},
    rootIds: [],
    activeRootIndex: 0,
    headId: null,
  };
}

export function createConversation(id) {
  return {
    id,
    title: "New conversation",
    difficulty: "intermediate",
    messageTree: createEmptyTree(),
    createdAt: Date.now(),
  };
}

/** Strip tree-internal fields for display / API payloads */
export function nodeToDisplay(node) {
  if (!node) return node;
  const {
    parentId,
    children,
    activeChildIndex,
    ...rest
  } = node;
  return rest;
}

/** Migrate legacy flat `messages: []` arrays into a tree */
export function normalizeConversation(conv) {
  if (!conv) return conv;

  if (conv.messageTree?.nodes) {
    return {
      ...conv,
      difficulty: conv.difficulty || "intermediate",
    };
  }

  // Server / legacy storage may keep the tree in `messages`
  if (conv.messages?.nodes) {
    return {
      ...conv,
      difficulty: conv.difficulty || "intermediate",
      messageTree: conv.messages,
      messages: undefined,
    };
  }

  const flat = Array.isArray(conv.messages) ? conv.messages : [];
  return {
    ...conv,
    difficulty: conv.difficulty || "intermediate",
    messageTree: migrateFlatToTree(flat),
    messages: undefined,
  };
}

export function migrateFlatToTree(flat) {
  const tree = createEmptyTree();
  if (!flat.length) return tree;

  let parentId = null;

  for (const msg of flat) {
    const node = {
      id: msg.id,
      role: msg.role,
      content: msg.content ?? "",
      parentId,
      children: [],
      activeChildIndex: 0,
      ...(msg.attachment ? { attachment: msg.attachment } : {}),
      ...(msg.artifacts ? { artifacts: msg.artifacts } : {}),
    };

    tree.nodes[node.id] = node;

    if (parentId === null) {
      tree.rootIds.push(node.id);
    } else {
      tree.nodes[parentId].children.push(node.id);
    }

    parentId = node.id;
    tree.headId = node.id;
  }

  tree.activeRootIndex = Math.max(0, tree.rootIds.length - 1);
  return tree;
}

/** Walk the active branch from root to leaf */
export function resolveActivePath(tree) {
  if (!tree?.nodes || !tree.rootIds?.length) return [];

  const path = [];
  let id = tree.rootIds[tree.activeRootIndex ?? 0];

  while (id) {
    const node = tree.nodes[id];
    if (!node) break;

    path.push(nodeToDisplay(node));

    if (!node.children?.length) break;

    const idx = node.activeChildIndex ?? node.children.length - 1;
    id = node.children[idx];
  }

  return path;
}

/** Deepest node on the branch starting at `startId` */
export function getBranchLeaf(tree, startId) {
  let id = startId;
  while (id) {
    const node = tree.nodes[id];
    if (!node?.children?.length) return id;
    const idx = node.activeChildIndex ?? node.children.length - 1;
    id = node.children[idx];
  }
  return startId;
}

/** Sibling info for branch navigator (1/2, 2/2, …) — user messages only */
export function getBranchInfo(tree, messageId) {
  const node = tree.nodes[messageId];
  if (!node || node.role !== "user") return null;

  let siblings;
  if (node.parentId) {
    siblings = tree.nodes[node.parentId]?.children ?? [];
  } else {
    siblings = tree.rootIds;
  }

  if (siblings.length <= 1) return null;

  const index = siblings.indexOf(messageId);
  if (index === -1) return null;

  return { index: index + 1, total: siblings.length, messageId };
}

/** Switch left/right among sibling branches */
export function switchBranch(tree, messageId, direction) {
  const node = tree.nodes[messageId];
  if (!node) return tree;

  let siblings;
  let currentIndex;

  if (node.parentId) {
    const parent = tree.nodes[node.parentId];
    if (!parent) return tree;
    siblings = parent.children;
    currentIndex = siblings.indexOf(messageId);
    if (currentIndex === -1) return tree;

    const newIndex = currentIndex + direction;
    if (newIndex < 0 || newIndex >= siblings.length) return tree;

    const nodes = {
      ...tree.nodes,
      [node.parentId]: { ...parent, activeChildIndex: newIndex },
    };
    const newHead = getBranchLeaf({ ...tree, nodes }, siblings[newIndex]);
    return { ...tree, nodes, headId: newHead };
  }

  siblings = tree.rootIds;
  currentIndex = siblings.indexOf(messageId);
  if (currentIndex === -1) return tree;

  const newIndex = currentIndex + direction;
  if (newIndex < 0 || newIndex >= siblings.length) return tree;

  const newHead = getBranchLeaf(tree, siblings[newIndex]);
  return { ...tree, activeRootIndex: newIndex, headId: newHead };
}

/** Edit: create a new user-message sibling and make it the active head */
export function createUserBranch(tree, userMessageId, newContent) {
  const original = tree.nodes[userMessageId];
  if (!original || original.role !== "user") return tree;

  const trimmed = newContent.trim();
  if (!trimmed) return tree;

  const newNode = {
    id: uuidv4(),
    role: "user",
    content: trimmed,
    parentId: original.parentId,
    children: [],
    activeChildIndex: 0,
    ...(original.attachment ? { attachment: original.attachment } : {}),
  };

  const nodes = { ...tree.nodes, [newNode.id]: newNode };

  if (original.parentId) {
    const parent = { ...nodes[original.parentId] };
    const siblingIndex = parent.children.length;
    parent.children = [...parent.children, newNode.id];
    parent.activeChildIndex = siblingIndex;
    nodes[original.parentId] = parent;
    return { ...tree, nodes, headId: newNode.id };
  }

  const rootIds = [...tree.rootIds, newNode.id];
  return {
    ...tree,
    nodes,
    rootIds,
    activeRootIndex: rootIds.length - 1,
    headId: newNode.id,
  };
}

export function appendNodeToTree(tree, msg) {
  const node = {
    id: msg.id,
    role: msg.role,
    content: msg.content ?? "",
    parentId: tree.headId,
    children: [],
    activeChildIndex: 0,
    ...(msg.attachment ? { attachment: msg.attachment } : {}),
    ...(msg.artifacts ? { artifacts: msg.artifacts } : {}),
    ...(msg.streaming != null ? { streaming: msg.streaming } : {}),
    ...(msg.searching != null ? { searching: msg.searching } : {}),
  };

  const nodes = { ...tree.nodes, [node.id]: node };

  if (tree.headId && nodes[tree.headId]) {
    const parent = { ...nodes[tree.headId] };
    parent.children = [...parent.children, node.id];
    nodes[tree.headId] = parent;
    return { ...tree, nodes, headId: node.id };
  }

  const rootIds = [...tree.rootIds, node.id];
  return {
    ...tree,
    nodes,
    rootIds,
    activeRootIndex: rootIds.length - 1,
    headId: node.id,
  };
}

export function updateNodeInTree(tree, nodeId, patch) {
  const existing = tree.nodes[nodeId];
  if (!existing) return tree;

  const nodes = {
    ...tree.nodes,
    [nodeId]: {
      ...existing,
      ...patch,
      parentId: existing.parentId,
      children: existing.children,
      activeChildIndex: existing.activeChildIndex,
    },
  };

  return { ...tree, nodes };
}

export function removeNodeFromActivePath(tree, nodeId) {
  const node = tree.nodes[nodeId];
  if (!node) return tree;

  const nodes = { ...tree.nodes };

  if (node.parentId && nodes[node.parentId]) {
    const parent = { ...nodes[node.parentId] };
    parent.children = parent.children.filter((id) => id !== nodeId);
    if (parent.activeChildIndex >= parent.children.length) {
      parent.activeChildIndex = Math.max(0, parent.children.length - 1);
    }
    nodes[node.parentId] = parent;
    return { ...tree, nodes, headId: node.parentId };
  }

  const rootIds = tree.rootIds.filter((id) => id !== nodeId);
  const activeRootIndex = Math.min(tree.activeRootIndex ?? 0, Math.max(0, rootIds.length - 1));
  const headId = rootIds.length ? getBranchLeaf({ ...tree, nodes, rootIds }, rootIds[activeRootIndex]) : null;

  return { ...tree, nodes, rootIds, activeRootIndex, headId };
}

/**
 * Bridge useChat's flat-path updaters to the tree.
 * useChat still works with a linear active path; this reconciles changes.
 */
export function applyPathUpdaterToTree(tree, updater) {
  const oldPath = resolveActivePath(tree);
  const newPath = updater(oldPath);

  if (newPath === oldPath) return tree;

  // Same length — update nodes in place (streaming, searching, etc.)
  if (newPath.length === oldPath.length) {
    let updated = tree;
    let sameIds = true;
    for (let i = 0; i < newPath.length; i++) {
      if (oldPath[i].id !== newPath[i].id) {
        sameIds = false;
        break;
      }
    }
    if (sameIds) {
      for (let i = 0; i < newPath.length; i++) {
        if (JSON.stringify(oldPath[i]) !== JSON.stringify(newPath[i])) {
          updated = updateNodeInTree(updated, newPath[i].id, newPath[i]);
        }
      }
      return updated;
    }
  }

  // Append one message to the active path
  if (
    newPath.length === oldPath.length + 1 &&
    oldPath.every((m, i) => m.id === newPath[i].id)
  ) {
    return appendNodeToTree(tree, newPath[newPath.length - 1]);
  }

  // Remove trailing message(s) — regenerate or failed stream cleanup
  if (
    newPath.length < oldPath.length &&
    newPath.every((m, i) => m.id === oldPath[i].id)
  ) {
    let updated = tree;
    for (let i = oldPath.length - 1; i >= newPath.length; i--) {
      updated = removeNodeFromActivePath(updated, oldPath[i].id);
    }
    return updated;
  }

  // Filter removed a specific empty assistant
  if (newPath.length === oldPath.length - 1) {
    const removed = oldPath.find((m) => !newPath.some((n) => n.id === m.id));
    if (removed) {
      return removeNodeFromActivePath(tree, removed.id);
    }
  }

  return tree;
}

/** Payload for server persistence (stored in `messages` field for compat) */
export function treeToStorage(tree) {
  return tree;
}

export function storageToTree(stored) {
  if (stored?.nodes) return stored;
  if (Array.isArray(stored)) return migrateFlatToTree(stored);
  return createEmptyTree();
}
