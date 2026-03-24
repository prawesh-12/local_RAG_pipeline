export type AuthResponse = {
    token: string;
    user: {
        id: string;
        email: string;
    };
};

export type DocumentCounts = {
    total: number;
    processing: number;
    ready: number;
    failed: number;
};

export type SessionSummary = {
    id: string;
    user_id: string;
    title: string;
    section_type: string;
    status: string;
    created_at: string;
    document_counts: DocumentCounts;
    can_chat: boolean;
};

export type DocumentRecord = {
    id: string;
    session_id: string;
    file_name: string;
    file_path: string;
    status:
        | "queued"
        | "uploaded"
        | "processing"
        | "chunking"
        | "chunked"
        | "indexed"
        | "ready"
        | "failed";
    chunk_count: number | null;
    uploaded_at: string;
    processed_at: string | null;
};

export type SessionDetail = SessionSummary & {
    documents: DocumentRecord[];
};

export type ChatMessage = {
    id: string;
    session_id: string;
    role: "human" | "ai";
    content: string;
    created_at: string;
};
