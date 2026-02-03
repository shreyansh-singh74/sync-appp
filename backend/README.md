
Main sync function - orchestrates the entire process

OPTIMIZED Flow:
1. Receive all shows (already fetched by caller)
2. Create job run record
3. Chunk data into batches of 100
4. Process batches in PARALLEL (max 3 concurrent):
   - Insert into sync table (bulk)
   - Batch lookup existing masters
   - Categorize in-memory (insert/update/skip)
   - Batch insert new records
   - Batch update changed records
   - Batch update sync statuses
5. Update job run with final stats
