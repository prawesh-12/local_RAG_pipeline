from langchain_text_splitters import RecursiveCharacterTextSplitter

text = """
I am trying to learn some of the ai stuffs basically it is more related to the RAG pipelines and i am going to implement it using the aws services like the bedrock.
I want to build a clean ingestion flow with chunking, embedding generation, and retrieval so I can answer questions from my own documents.
""".strip()

text_splitter = RecursiveCharacterTextSplitter(
    chunk_size=120,
    chunk_overlap=20,
    separators=["\n\n", "\n", ". ", " ", ""],
)

documents = text_splitter.create_documents([text])

print(f"Total chunks: {len(documents)}")
for index, doc in enumerate(documents, start=1):
    print(f"Chunk {index}: {doc.page_content}")