import Joi from 'joi';
import { endpoint } from '../../lib/api-router';

export const schema = {
  registerProvider: endpoint('post', '/auth/register/provider'),
};

const email = Joi.string().trim().lowercase().email({ tlds: { allow: false } }).max(255).required();
const password = Joi.string().min(15).max(128).required();
const phone = Joi.string().pattern(/^\+[1-9][0-9]{8,14}$/);
const name = Joi.string().trim().min(2).max(150);
const token = Joi.string().min(32).max(256).required();
export const registerCustomerSchema = Joi.object({ fullName: name.required(), email, phone, password: password.min(10) }).required();
export const resendVerificationSchema = Joi.object({ email }).required();
export const verifyEmailSchema = Joi.object({ token }).required();
export const forgotPasswordSchema = Joi.object({ email }).required();
export const resetPasswordSchema = Joi.object({ token, password }).required();
export const loginSchema = Joi.object({ email, password: Joi.string().max(128).required() }).required();
export const refreshSchema = Joi.object({ refreshToken: token }).required();
export const logoutSchema = Joi.object({ refreshToken: token }).required();
