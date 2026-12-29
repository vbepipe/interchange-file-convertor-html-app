// Parquet, reading and writing.
import { parquetMetadata, parquetReadObjects, parquetSchema } from 'hyparquet';
import { compressors } from 'hyparquet-compressors';
import { parquetWriteBuffer } from 'hyparquet-writer';

globalThis.PQ = { compressors, parquetMetadata, parquetReadObjects, parquetSchema, parquetWriteBuffer };
