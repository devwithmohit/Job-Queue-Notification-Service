import { ZodError } from 'zod';

/**
 * Middleware factory to validate Express request targets (body, query, params) using Zod.
 */
export function validate(schema, source = 'body') {
  return async (req, res, next) => {
    try {
      const dataToValidate = req[source];
      const parsedData = await schema.parseAsync(dataToValidate);
      req[source] = parsedData; // Assign sanitized/coerced values
      next();
    } catch (error) {
      if (error instanceof ZodError) {
        const formattedErrors = error.issues.map((issue) => ({
          field: issue.path.join('.'),
          message: issue.message,
          rule: issue.code,
        }));

        return res.status(400).json({
          status: 'fail',
          statusCode: 400,
          message: 'Validation failed for request parameters',
          errors: formattedErrors,
        });
      }
      next(error);
    }
  };
}

export default validate;
