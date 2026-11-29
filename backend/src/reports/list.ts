import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  QueryCommand,
} from "@aws-sdk/lib-dynamodb";
import type { APIGatewayProxyHandlerV2 } from "aws-lambda";
import { listReportsHandler } from "./list-handler";
import type { IncidentItem, ReportFilters } from "../shared/model";

const dynamo = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const tableName = process.env.TABLE_NAME;
if (!tableName) {
  throw new Error("TABLE_NAME must be configured.");
}

const handlerImplementation = listReportsHandler({
  store: {
    async list(filters: ReportFilters) {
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
          ScanIndexForward: false,
          Limit: 100,
        }),
      );
      return (result.Items ?? []) as IncidentItem[];
    },
  },
});

export const handler: APIGatewayProxyHandlerV2 = async (event) =>
  handlerImplementation(event);
