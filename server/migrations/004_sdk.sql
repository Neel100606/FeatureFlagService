-- SDK key lookup: every SDK request hashes its key and finds the environment by this column.
CREATE INDEX IF NOT EXISTS environments_sdk_key_hash_idx ON environments (sdk_key_hash);
