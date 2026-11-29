import {
  DynamoDBClient,
} from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  PutCommand,
} from "@aws-sdk/lib-dynamodb";
import { S3Client } from "@aws-sdk/client-s3";
import { createPresignedPost } from "@aws-sdk/s3-presigned-post";
import type { APIGatewayProxyHandlerV2 } from "aws-lambda";
import { createReportHandler } from "./create-handler";

const dynamo = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const s3 = new S3Client({});

const tableName = process.env.TABLE_NAME;
const bucketName = process.env.PHOTOS_BUCKET_NAME;
if (!tableName || !bucketName) {
  throw new Error("TABLE_NAME and PHOTOS_BUCKET_NAME must be configured.");
}

const handlerImplementation = createReportHandler({
  store: {
    async create(item) {
      await dynamo.send(
        new PutCommand({
          TableName: tableName,
          Item: item,
          ConditionExpression: "attribute_not_exists(PK)",
        }),
      );
    },
  },
  signer: {
    createPostForm(key, contentType) {
      return createPresignedPost(
        s3,
        {
          Bucket: bucketName,
          Key: key,
          Expires: 300,
          Fields: { "Content-Type": contentType },
          Conditions: [
            ["eq", "$Content-Type", contentType],
            ["content-length-range", 1, 150 * 1024],
          ],
        },
      );
    },
  },
});

export const handler: APIGatewayProxyHandlerV2 = async (event) =>
  handlerImplementation(event);
