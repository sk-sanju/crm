const fs = require('fs');

const mongoose = require('@/db/pgOrm');

import type { Request, Response } from 'express';

const mail = async (req: Request, res: Response) => {
  return res.status(200).json({
    success: true,
    result: null,
    message: 'Email feature is not configured',
  });
};

module.exports = mail;

export {};
