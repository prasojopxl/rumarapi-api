import Joi from 'joi';
export const updateUserSchema = Joi.object({ fullName: Joi.string().trim().min(2).max(150), phone: Joi.string().pattern(/^\+[1-9][0-9]{8,14}$/).allow(null) }).min(1).required();
export const paginationSchema = Joi.object({ page: Joi.number().integer().min(1).max(1000000).default(1), pageSize: Joi.number().integer().min(1).max(100).default(20) });
export const userIdSchema = Joi.string().guid().required();
