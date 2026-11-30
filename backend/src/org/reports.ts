import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  QueryCommand,
} from "@aws-sdk/lib-dynamodb";
import type { APIGatewayProxyHandlerV2 } from "aws-lambda";
import type { IncidentItem } from "../shared/model";
import { listOrganisationReportsHandler } from "./list-handler";

const dynamo = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const tableName = process.env.TABLE_NAME;
if (!tableName) {
  throw new Error("TABLE_NAME must be configured.");
}

const handlerImplementation = listOrganisationReportsHandler({
  store: {
    async list(filters) {
      const expressionValues: Record<string, string> = {
        ":feed": "FEED#HARARE",
      };
      const expressionNames: Record<string, string> = {};
      const filterTerms: string[] = [];

      if (filters.category) {
        expressionNames["#category"] = "category";
        expressionValues[":category"] = filters.category;
        filterTerms.push("#category = :category");
      }
      if (filters.severity) {
        expressionNames["#severity"] = "severity";
        expressionValues[":severity"] = filters.severity;
        filterTerms.push("#severity = :severity");
      }
      if (filters.status) {
        expressionNames["#status"] = "status";
        expressionValues[":status"] = filters.status;
        filterTerms.push("#status = :status");
      }

      const result = await dynamo.send(
        new QueryCommand({
          TableName: tableName,
          IndexName: "PublicFeedIndex",
          KeyConditionExpression: "GSI1PK = :feed",
          ExpressionAttributeValues: expressionValues,
          ...(Object.keys(expressionNames).length > 0
            ? { ExpressionAttributeNames: expressionNames }
            : {}),
          ...(filterTerms.length > 0
            ? { FilterExpression: filterTerms.join(" AND ") }
            : {}),
          ...(filters.cursor ? { ExclusiveStartKey: filters.cursor } : {}),
          ScanIndexForward: false,
          Limit: filters.limit,
        }),
      );
      return {
        items: (result.Items ?? []) as IncidentItem[],
        ...(result.LastEvaluatedKey
          ? {
              nextCursor: result.LastEvaluatedKey as Record<string, string>,
            }
          : {}),
      };
    },
  },
});

export const handler: APIGatewayProxyHandlerV2 = async (event) =>
  handlerImplementation(event);
