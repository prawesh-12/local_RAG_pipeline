"use client";

import { useCallback } from "react";

import { extractErrorMessage } from "@/lib/errors";
import { getToken } from "@/lib/auth";
import { api } from "@/lib/api";
import { useChatStore } from "@/store/use-chat-store";

type UseChatOptions = {
    onComplete?: () => Promise<void> | void;
};

function parseSseEvent(rawEvent: string) {
    const payload = rawEvent
        .split("\n")
        .filter((entry) => entry.startsWith("data:"))
        .map((entry) => entry.replace(/^data:\s?/, ""))
        .join("\n")
        .trim();

    return payload;
}

function isReadableStreamError(error: unknown) {
    const message = extractErrorMessage(error, "").toLowerCase();
    return (
        message.includes("body stream") ||
        message.includes("readable stream") ||
        message.includes("stream")
    );
}

function getErrorMessage(error: unknown) {
    const rawMessage = extractErrorMessage(error, "").toLowerCase();

    if (
        rawMessage.includes("failed to fetch") ||
        rawMessage.includes("network") ||
        rawMessage.includes("cors") ||
        rawMessage.includes("ecconn") ||
        rawMessage.includes("timeout")
    ) {
        return "Could not reach the AI service. Please check your backend connection.";
    }

    return "Could not reach the AI service. Please check your backend connection.";
}

export function useChat(sessionId: string, options: UseChatOptions = {}) {
    const start = useChatStore((state) => state.start);
    const appendToken = useChatStore((state) => state.appendToken);
    const setSources = useChatStore((state) => state.setSources);
    const finish = useChatStore((state) => state.finish);
    const setError = useChatStore((state) => state.setError);

    const submitQuestion = useCallback(
        async (question: string) => {
            const token = getToken();
            if (!token) {
                setError("You are not signed in.");
                return;
            }

            start(question);

            try {
                const baseUrl = api.defaults.baseURL?.replace(/\/$/, "") ?? "";
                const streamUrl = `${baseUrl}/sessions/${sessionId}/chat/stream`;

                let response: Response;
                try {
                    response = await fetch(streamUrl, {
                        method: "POST",
                        headers: {
                            "Content-Type": "application/json",
                            Authorization: `Bearer ${token}`,
                        },
                        body: JSON.stringify({ question }),
                    });
                } catch (networkError) {
                    throw new Error(getErrorMessage(networkError));
                }

                if (!response.ok) {
                    const payload = (await response
                        .json()
                        .catch(() => null)) as { detail?: string } | null;
                    throw new Error(
                        payload?.detail ?? "Failed to start the answer stream.",
                    );
                }

                if (!response.body) {
                    throw new Error(
                        "The server did not return a readable stream.",
                    );
                }

                const reader = response.body.getReader();
                const decoder = new TextDecoder();
                let buffer = "";
                let pendingSources: string[] = [];
                let sawDone = false;

                const processEvent = async (rawEvent: string) => {
                    const data = parseSseEvent(rawEvent);
                    if (!data) {
                        return;
                    }

                    if (data === "[DONE]") {
                        sawDone = true;
                        if (pendingSources.length > 0) {
                            setSources(pendingSources);
                        }
                        finish();
                        await options.onComplete?.();
                        return;
                    }

                    const parsed = JSON.parse(data) as {
                        token?: string;
                        sources?: string[];
                        error?: string;
                    };
                    if (parsed.error) {
                        setError(parsed.error);
                        sawDone = true;
                        return;
                    }
                    if (parsed.token) {
                        appendToken(parsed.token);
                    }
                    if (parsed.sources) {
                        pendingSources = parsed.sources;
                    }
                };

                while (true) {
                    try {
                        const { done, value } = await reader.read();
                        if (done) {
                            break;
                        }

                        buffer += decoder.decode(value, { stream: true });
                        const events = buffer.split("\n\n");
                        buffer = events.pop() ?? "";

                        for (const rawEvent of events) {
                            await processEvent(rawEvent);
                            if (sawDone) {
                                return;
                            }
                        }
                    } catch (streamError) {
                        if (
                            isReadableStreamError(streamError) &&
                            pendingSources.length > 0
                        ) {
                            setSources(pendingSources);
                        }
                        throw streamError;
                    }
                }

                buffer += decoder.decode();
                if (buffer.trim()) {
                    await processEvent(buffer);
                    if (sawDone) {
                        return;
                    }
                }
                if (pendingSources.length > 0) {
                    setSources(pendingSources);
                }
                finish();
                await options.onComplete?.();
            } catch (error) {
                setError(getErrorMessage(error));
            }
        },
        [appendToken, finish, options, sessionId, setError, setSources, start],
    );

    return { submitQuestion };
}
