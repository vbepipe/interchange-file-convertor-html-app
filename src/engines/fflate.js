// ZIP and deflate. This one sits in the page unpacked, because older browsers need it to unpack the others.
import { gunzipSync, inflateSync, unzipSync, zipSync, zlibSync } from 'fflate';

globalThis.fflate = { gunzipSync, inflateSync, unzipSync, zipSync, zlibSync };
