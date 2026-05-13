const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

function toBool(value, fallback = false) {
  const raw = String(value ?? '').trim().toLowerCase();
  if (!raw) return fallback;
  return raw === 'true';
}

function joinKey(...parts) {
  return parts.map((part) => String(part || '').replace(/^\/+|\/+$/g, '')).filter(Boolean).join('/');
}

function sha256Hex(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function hmac(key, value, encoding) {
  return crypto.createHmac('sha256', key).update(value).digest(encoding);
}

function extensionForMimeType(mimeType) {
  const normalized = String(mimeType || '').trim().toLowerCase();
  if (normalized === 'application/pdf') return '.pdf';
  if (normalized === 'image/png') return '.png';
  if (normalized === 'image/jpeg') return '.jpg';
  if (normalized === 'image/webp') return '.webp';
  if (normalized === 'image/gif') return '.gif';
  if (normalized === 'text/plain') return '.txt';
  return '';
}

function ensureDirectory(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

function createLocalAdapter(options) {
  const dataDir = options.dataDir;
  const filesDir = options.filesDir;

  function absoluteStoredPath(storagePath) {
    return path.resolve(dataDir, String(storagePath || '').replace(/\//g, path.sep));
  }

  return {
    driver: 'local',
    mode: 'single-instance-local-disk',
    async assertReady() {
      ensureDirectory(dataDir);
      ensureDirectory(filesDir);
      const probePath = path.join(dataDir, `.write-test-${process.pid}-${Date.now()}.tmp`);
      fs.writeFileSync(probePath, 'ok');
      fs.unlinkSync(probePath);
    },
    async write({ tenantId, bucket, fileId, buffer, mimeType }) {
      const dir = path.join(filesDir, String(tenantId || '').trim(), bucket);
      ensureDirectory(dir);
      const filename = `${String(fileId || Date.now()).trim()}${extensionForMimeType(mimeType)}`;
      const absolutePath = path.join(dir, filename);
      fs.writeFileSync(absolutePath, buffer);
      return {
        storagePath: path.relative(dataDir, absolutePath).replace(/\\/g, '/'),
        mimeType,
        sizeBytes: buffer.length
      };
    },
    async read(storagePath) {
      const absolutePath = absoluteStoredPath(storagePath);
      if (!fs.existsSync(absolutePath) || !fs.statSync(absolutePath).isFile()) {
        return null;
      }
      return {
        body: fs.readFileSync(absolutePath)
      };
    },
    async remove(storagePath) {
      const absolutePath = absoluteStoredPath(storagePath);
      if (fs.existsSync(absolutePath) && fs.statSync(absolutePath).isFile()) {
        fs.unlinkSync(absolutePath);
      }
      return true;
    },
    async removeTenant(tenantId) {
      const absoluteTenantDir = path.join(filesDir, String(tenantId || '').trim());
      fs.rmSync(absoluteTenantDir, { recursive: true, force: true });
      return true;
    }
  };
}

function createS3Adapter(options) {
  const bucket = String(process.env.HITAS_FILE_STORAGE_BUCKET || '').trim();
  const region = String(process.env.HITAS_FILE_STORAGE_REGION || 'us-east-1').trim();
  const endpoint = String(process.env.HITAS_FILE_STORAGE_ENDPOINT || '').trim();
  const accessKeyId = String(process.env.HITAS_FILE_STORAGE_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = String(process.env.HITAS_FILE_STORAGE_SECRET_ACCESS_KEY || '').trim();
  const forcePathStyle = toBool(process.env.HITAS_FILE_STORAGE_FORCE_PATH_STYLE, Boolean(endpoint));

  function assertConfig() {
    if (!bucket || !region || !accessKeyId || !secretAccessKey) {
      throw new Error('S3 storage requires HITAS_FILE_STORAGE_BUCKET, HITAS_FILE_STORAGE_REGION, HITAS_FILE_STORAGE_ACCESS_KEY_ID, and HITAS_FILE_STORAGE_SECRET_ACCESS_KEY.');
    }
  }

  function buildBaseUrl() {
    if (endpoint) return endpoint.replace(/\/+$/, '');
    return `https://s3.${region}.amazonaws.com`;
  }

  function buildObjectUrl(storagePath) {
    const baseUrl = buildBaseUrl();
    const encodedPath = String(storagePath || '').split('/').map(encodeURIComponent).join('/');
    if (forcePathStyle) {
      return `${baseUrl}/${encodeURIComponent(bucket)}/${encodedPath}`;
    }
    const url = new URL(baseUrl);
    return `${url.protocol}//${bucket}.${url.host}/${encodedPath}`;
  }

  function buildBucketUrl() {
    const baseUrl = buildBaseUrl();
    if (forcePathStyle) {
      return `${baseUrl}/${encodeURIComponent(bucket)}`;
    }
    const url = new URL(baseUrl);
    return `${url.protocol}//${bucket}.${url.host}/`;
  }

  function decodeXmlEntities(value) {
    return String(value || '')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&amp;/g, '&');
  }

  function signRequest(method, requestUrl, payloadBuffer = Buffer.alloc(0), extraHeaders = {}) {
    const url = new URL(requestUrl);
    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
    const dateStamp = amzDate.slice(0, 8);
    const payloadHash = sha256Hex(payloadBuffer);
    const headers = {
      host: url.host,
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
      ...extraHeaders
    };

    const canonicalHeaders = Object.entries(headers)
      .map(([key, value]) => [String(key).toLowerCase().trim(), String(value).trim()])
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, value]) => `${key}:${value}\n`)
      .join('');
    const signedHeaders = Object.keys(headers)
      .map((key) => String(key).toLowerCase().trim())
      .sort()
      .join(';');
    const canonicalRequest = [
      method,
      url.pathname,
      url.searchParams.toString(),
      canonicalHeaders,
      signedHeaders,
      payloadHash
    ].join('\n');

    const credentialScope = `${dateStamp}/${region}/s3/aws4_request`;
    const stringToSign = [
      'AWS4-HMAC-SHA256',
      amzDate,
      credentialScope,
      sha256Hex(canonicalRequest)
    ].join('\n');

    const kDate = hmac(`AWS4${secretAccessKey}`, dateStamp);
    const kRegion = hmac(kDate, region);
    const kService = hmac(kRegion, 's3');
    const kSigning = hmac(kService, 'aws4_request');
    const signature = hmac(kSigning, stringToSign, 'hex');

    return {
      ...headers,
      Authorization: `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`
    };
  }

  async function request(method, requestUrl, payloadBuffer, extraHeaders = {}) {
    const body = payloadBuffer && payloadBuffer.length ? payloadBuffer : undefined;
    const headers = signRequest(method, requestUrl, payloadBuffer || Buffer.alloc(0), extraHeaders);
    const response = await fetch(requestUrl, { method, headers, body });
    if (!response.ok) {
      const text = await response.text().catch(() => '');
      throw new Error(`S3 ${method} ${requestUrl} failed with ${response.status}: ${text || response.statusText}`);
    }
    return response;
  }

  async function listKeysForPrefix(prefix) {
    const keys = [];
    let continuationToken = '';

    while (true) {
      const listUrl = new URL(buildBucketUrl());
      listUrl.searchParams.set('list-type', '2');
      listUrl.searchParams.set('prefix', prefix);
      if (continuationToken) {
        listUrl.searchParams.set('continuation-token', continuationToken);
      }

      const response = await request('GET', listUrl.toString(), Buffer.alloc(0));
      const xml = await response.text();
      const keyPattern = /<Key>([^<]+)<\/Key>/g;
      let match = keyPattern.exec(xml);
      while (match) {
        keys.push(decodeXmlEntities(match[1]));
        match = keyPattern.exec(xml);
      }

      const nextTokenMatch = xml.match(/<NextContinuationToken>([^<]+)<\/NextContinuationToken>/);
      continuationToken = decodeXmlEntities(nextTokenMatch?.[1] || '');
      if (!continuationToken) {
        break;
      }
    }

    return keys;
  }

  return {
    driver: 's3',
    mode: 'object-storage',
    async assertReady() {
      assertConfig();
      await request('HEAD', buildBucketUrl(), Buffer.alloc(0));
    },
    async write({ tenantId, bucket: folder, fileId, buffer, mimeType }) {
      assertConfig();
      const storagePath = joinKey(String(tenantId || '').trim(), folder, `${String(fileId || Date.now()).trim()}${extensionForMimeType(mimeType)}`);
      await request('PUT', buildObjectUrl(storagePath), buffer, { 'content-type': mimeType });
      return {
        storagePath,
        mimeType,
        sizeBytes: buffer.length
      };
    },
    async read(storagePath) {
      assertConfig();
      const response = await request('GET', buildObjectUrl(storagePath), Buffer.alloc(0));
      return {
        body: Buffer.from(await response.arrayBuffer())
      };
    },
    async remove(storagePath) {
      assertConfig();
      await request('DELETE', buildObjectUrl(storagePath), Buffer.alloc(0));
      return true;
    },
    async removeTenant(tenantId) {
      assertConfig();
      const normalizedTenantId = String(tenantId || '').trim();
      if (!normalizedTenantId) return false;
      const keys = await listKeysForPrefix(`${normalizedTenantId}/`);
      for (const key of keys) {
        await request('DELETE', buildObjectUrl(key), Buffer.alloc(0));
      }
      return true;
    }
  };
}

function createFileStorage(options) {
  const driver = String(process.env.HITAS_FILE_STORAGE_DRIVER || 'local').trim().toLowerCase();
  const allowLocalFileStorage = toBool(process.env.HITAS_ALLOW_LOCAL_FILE_STORAGE, !options.isProduction);
  let adapter = null;

  function getAdapter() {
    if (adapter) return adapter;
    if (driver === 'local') {
      adapter = createLocalAdapter(options);
      return adapter;
    }
    if (driver === 's3') {
      adapter = createS3Adapter(options);
      return adapter;
    }
    throw new Error(`Unsupported HITAS_FILE_STORAGE_DRIVER "${driver}". Supported drivers: local, s3.`);
  }

  return {
    driver,
    allowLocalFileStorage,
    async assertReady() {
      if (driver === 'local' && options.isProduction && !allowLocalFileStorage) {
        throw new Error('Production local file storage is disabled by default. Set HITAS_ALLOW_LOCAL_FILE_STORAGE=true only for a single-instance deployment with persistent storage.');
      }
      await getAdapter().assertReady();
    },
    async getHealthStatus() {
      const status = {
        ok: true,
        driver,
        localAllowed: allowLocalFileStorage,
        production: options.isProduction,
        mode: getAdapter().mode
      };
      try {
        await this.assertReady();
        return status;
      } catch (error) {
        status.ok = false;
        status.error = error.message || 'File storage health check failed.';
        return status;
      }
    },
    async writeTenantFile({ tenantId, bucket, fileId, buffer, mimeType }) {
      const result = await getAdapter().write({ tenantId, bucket, fileId, buffer, mimeType });
      return {
        mimeType: result.mimeType,
        sizeBytes: result.sizeBytes,
        contentPath: result.storagePath
      };
    },
    async readStoredFile(contentPath) {
      return getAdapter().read(contentPath);
    },
    async deleteStoredFile(contentPath) {
      if (!String(contentPath || '').trim()) return false;
      return getAdapter().remove(contentPath);
    },
    async deleteTenantFiles(tenantId) {
      if (!String(tenantId || '').trim()) return false;
      return getAdapter().removeTenant(String(tenantId || '').trim());
    }
  };
}

module.exports = {
  createFileStorage
};
