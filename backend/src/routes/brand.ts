import { Router, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';

/**
 * Serves the brand assets that emails link to. An email client can't read a
 * file off this server's disk or render a data URI, so the logo needs a plain
 * public URL it can fetch.
 */
export const brandRouter = Router();

const brandDir = path.join(process.cwd(), 'assets', 'brand');

const ASSETS: Record<string, string> = {
  'logo.png': 'image/png',
};

brandRouter.get('/:asset', (req: Request, res: Response): void => {
  const contentType = ASSETS[req.params.asset];
  if (!contentType) {
    res.status(404).json({ error: 'Unknown brand asset' });
    return;
  }

  const filePath = path.join(brandDir, req.params.asset);
  if (!fs.existsSync(filePath)) {
    console.error(`Brand asset missing on disk: ${filePath}`);
    res.status(404).json({ error: 'Brand asset not found' });
    return;
  }

  // The mark changes about once a rebrand, and mail clients cache hard anyway
  res.setHeader('Content-Type', contentType);
  res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
  fs.createReadStream(filePath).pipe(res);
});
