import {
  DynamoDBClient,
} from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  TransactWriteCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
import { S3Client } from "@aws-sdk/client-s3";
import { createPresignedPost } from "@aws-sdk/s3-presigned-post";
import type { APIGatewayProxyHandlerV2 } from "aws-lambda";
import { neighboringGeohashes } from "../shared/geohash";
import { severityForIncident } from "../shared/severity";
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
    async create(item, nearbyRepeats = []) {
      try {
        if (nearbyRepeats.length > 0) {
          await dynamo.send(
            new TransactWriteCommand({
              TransactItems: [
                {
                  Put: {
                    TableName: tableName,
                    Item: item,
                    ConditionExpression: "attribute_not_exists(PK)",
                  },
                },
                ...nearbyRepeats.map((repeat) => {
                  const repeatCount = repeat.repeatReportCount ?? 0;
                  return {
                    Update: {
                      TableName: tableName,
                      Key: { PK: repeat.PK, SK: "METADATA" },
                      UpdateExpression:
                        "SET repeatReportCount = if_not_exists(repeatReportCount, :zero) + :one, severity = :severity, updatedAt = :updatedAt",
                      ConditionExpression:
                        "confirmationCount = :confirmationCount AND (attribute_not_exists(repeatReportCount) OR repeatReportCount = :repeatReportCount)",
                      ExpressionAttributeValues: {
                        ":zero": 0,
                        ":one": 1,
                        ":repeatReportCount": repeatCount,
                        ":confirmationCount": repeat.confirmationCount,
                        ":severity": severityForIncident(
                          repeat.category,
                          repeat.confirmationCount,
                          true,
                        ),
                        ":updatedAt": item.createdAt,
                      },
                    },
                  };
                }),
              ],
            }),
          );
        } else {
          await dynamo.send(
            new PutCommand({
              TableName: tableName,
              Item: item,
              ConditionExpression: "attribute_not_exists(PK)",
            }),
          );
        }
        return item;
      } catch (error) {
        if (
          !(error instanceof Error) ||
          (error.name !== "ConditionalCheckFailedException" &&
            error.name !== "TransactionCanceledException")
        ) {
          throw error;
        }
        const existing = await this.get(item.id);
        if (existing) {
          if (existing.requestFingerprint === item.requestFingerprint) return existing;
          const conflict = new Error("Report request ID was already used.");
          conflict.name = "IdempotencyConflict";
          throw conflict;
        }
        throw error;
      }
    },
    async get(id) {
      const result = await dynamo.send(
        new GetCommand({
          TableName: tableName,
          Key: { PK: `INCIDENT#${id}`, SK: "METADATA" },
          ConsistentRead: true,
        }),
      );
      return (result.Item as import("../shared/model").IncidentItem | undefined) ?? null;
    },
    async nearby(latitude, longitude) {
      const hashes = neighboringGeohashes(latitude, longitude);
      const results = await Promise.all(
        hashes.map((hash) =>
          dynamo.send(
            new QueryCommand({
              TableName: tableName,
              IndexName: "GeohashIndex",
              KeyConditionExpression: "GSI3PK = :geohash",
              ExpressionAttributeValues: { ":geohash": `GEO#${hash}` },
              ScanIndexForward: false,
              Limit: 100,
            }),
          ),
        ),
      );
      return results.flatMap((result) =>
        (result.Items ?? []) as import("../shared/model").IncidentItem[],
      );
    },
  },
  rateLimits: {
    async consume(subjectHash, windowStart, expiresAt, limit) {
      try {
        await dynamo.send(
          new UpdateCommand({
            TableName: tableName,
            Key: {
              PK: `RATELIMIT#${subjectHash}`,
              SK: `WINDOW#${windowStart}`,
            },
            UpdateExpression: "SET expiresAt = :expiresAt ADD requestCount :one",
            ConditionExpression:
              "attribute_not_exists(requestCount) OR requestCount < :limit",
            ExpressionAttributeValues: {
              ":expiresAt": expiresAt,
              ":one": 1,
              ":limit": limit,
            },
          }),
        );
        return true;
      } catch (error) {
        if (error instanceof Error && error.name === "ConditionalCheckFailedException") {
          return false;
        }
        throw error;
      }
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
